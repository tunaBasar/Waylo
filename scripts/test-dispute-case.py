#!/usr/bin/env python3
"""Live check of D134 (dispute case file): Waylo asks the company ("Firmaya sor"), the company answers with a photo whose
GPS metadata is removed, an internal note is seen by neither the customer nor the company, a foreign company gets 404 on
the case, the 41st photo of a case is refused (SUPPORT_PHOTO_LIMIT), the outcome is recorded. Own throw-away company,
hotel, users and order, everything removed at the end. No money moves, no global setting.

  python3 scripts/test-dispute-case.py
"""
import importlib.util
import io
import pathlib
import secrets
import sys
import time
import uuid

from PIL import Image

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import hotel_helper as hh  # noqa: E402
import org_cleanup  # noqa: E402

_spec = importlib.util.spec_from_file_location('car_base', HERE / 'test-car-order.py')
co = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(co)
call, check, psql, data, err = co.call, co.check, co.psql, co.data, co.err
hotel_orgs, case_ids = [], []


def gps_jpeg():
    """A real JPEG with an EXIF GPS block (Istanbul) and a camera owner."""
    img = Image.new('RGB', (64, 48), (120, 90, 60))
    exif = Image.Exif()
    exif[0x013B] = 'Kamera Sahibi'  # Artist
    exif[0x8825] = {1: 'N', 2: (41.0, 0.0, 29.52), 3: 'E', 4: (28.0, 58.0, 42.24)}
    buf = io.BytesIO()
    img.save(buf, 'JPEG', exif=exif)
    return buf.getvalue()


def has_gps(raw):
    try:
        ex = Image.open(io.BytesIO(raw)).getexif()
        return bool(ex.get_ifd(0x8825)) or 0x013B in ex
    except Exception:  # noqa: BLE001
        return b'GPS' in raw


def upload(P, case, tok, content):
    body, ctype = co.multipart({}, 'hasar.jpg', content)
    return call('POST', f'{P}/support-cases/{case}/photos', token=tok, raw=body, headers={'Content-Type': ctype})


def main():
    tag = uuid.uuid4().hex[:8]
    u = {k: (f'dsp-{k}-{tag}@example.test', 'Ds1' + secrets.token_urlsafe(16)) for k in ('owner', 'rival', 'cust')}
    for e, pw in u.values():
        co.register(e, pw)
        psql('auth_db', f"UPDATE users SET email_verified = true WHERE email = '{e}'")
        time.sleep(13)
    t = {k: co.login(e, pw) for k, (e, pw) in u.items()}
    admin = co.login(co.env_value('WAYLO_BOOTSTRAP_ADMIN_EMAIL'), co.env_value('WAYLO_BOOTSTRAP_ADMIN_PASSWORD'))
    org = hh.make_org(co, admin, t['owner'], 'dsp')
    rival = hh.make_org(co, admin, t['rival'], 'dsp-rival')
    hotel_orgs.extend([org, rival])
    nights = hh.nights_from(5, 1)
    h = hh.make_hotel(co, admin, t['owner'], org, nights, label='D')
    s, b, _ = call('POST', '/api/quotes', {'hotelId': h['id'], 'roomTypeId': h['room']['id'], 'ratePlanId': h['plan']['id'], 'checkIn': nights[0],
                                           'checkOut': hh.nights_from(6, 1)[0], 'rooms': 1, 'adults': 2, 'childrenAges': []}, t['cust'])
    s, b, _ = call('POST', '/api/orders/hotel', {'quoteId': (data(b) or {}).get('quoteId')}, t['cust'])
    o = data(b) or {}
    check('fixture order 201', s == 201 and o.get('id'), (s, err(b)))
    if not o.get('id'):
        return
    co.order_ids.append(o['id'])
    item = o['items'][0]['id']

    print('\n=== case, Firmaya sor ===')
    s, b, _ = call('POST', '/api/me/support-cases', {'orderId': o['id'], 'orderItemId': item, 'subject': 'Araç iadesi ve hasar',
                                                     'message': 'Teslimde çizik yoktu, şimdi hasar bedeli istendi.'}, t['cust'])
    case = (data(b) or {}).get('id')
    check('customer opens the dispute', s in (200, 201) and case, (s, err(b)))
    if not case:
        return
    case_ids.append(case)
    s, b, _ = call('POST', f'/api/admin/support-cases/{case}/company-question', {'body': 'Teslim ve iade fotoğraflarını paylaşır mısınız?'}, admin)
    check('Waylo asks the company', s in (200, 201), (s, err(b)))
    s, b, _ = call('GET', f'/api/admin/support-cases/{case}', token=admin)
    check('companyAskedAt set on the case', bool((data(b) or {}).get('companyAskedAt')), (data(b) or {}).get('companyAskedAt'))
    P = f'/api/partner/organizations/{org}'
    s, b, _ = call('GET', f'{P}/support-cases/{case}', token=t['owner'])
    msgs = (data(b) or {}).get('messages') or []
    check('the company sees the question', s == 200 and any(m.get('kind') == 'COMPANY_QUESTION' for m in msgs), (s, [m.get('kind') for m in msgs]))

    print('\n=== photo with GPS, company answer ===')
    raw = gps_jpeg()
    check('fixture photo carries GPS', has_gps(raw))
    s, b, _ = upload(P, case, t['owner'], raw)
    pid = (data(b) or {}).get('id')
    check('company uploads the photo', s in (200, 201) and pid, (s, err(b)))
    s, b, _ = call('POST', f'{P}/support-cases/{case}/messages', {'body': 'İade fotoğrafı ekte.', 'photoIds': [pid]}, t['owner'])
    check('company answers with the photo', s in (200, 201), (s, err(b)))
    s, b, _ = call('GET', f'/api/admin/support-cases/{case}', token=admin)
    d = data(b) or {}
    check('the answer is a COMPANY_ANSWER and clears companyAskedAt', any(m.get('kind') == 'COMPANY_ANSWER' for m in d.get('messages') or [])
          and not d.get('companyAskedAt'), ([m.get('kind') for m in d.get('messages') or []], d.get('companyAskedAt')))
    for who, path, tok in (('customer', f'/api/me/support-cases/{case}/photos/{pid}', t['cust']),
                           ('company', f'{P}/support-cases/{case}/photos/{pid}', t['owner']),
                           ('Waylo', f'/api/admin/support-cases/{case}/photos/{pid}', admin)):
        s, body, _ = call('GET', path, token=tok)
        blob = body if isinstance(body, (bytes, bytearray)) else b''
        check(f'{who} downloads the photo without GPS and owner', s == 200 and blob[:2] == b'\xff\xd8' and not has_gps(blob), (s, len(blob)))

    print('\n=== internal note ===')
    note = 'İç not: firmanın önceki iki iadesi de tartışmalı ' + tag
    s, b, _ = call('POST', f'/api/admin/support-cases/{case}/messages', {'body': note, 'internal': True}, admin)
    check('Waylo writes an internal note', s in (200, 201), (s, err(b)))
    s, b, _ = call('GET', f'/api/me/support-cases/{case}', token=t['cust'])
    check('the customer does not see it', s == 200 and tag not in str(b), s)
    s, b, _ = call('GET', f'{P}/support-cases/{case}', token=t['owner'])
    check('the company does not see it', s == 200 and tag not in str(b), s)
    s, b, _ = call('GET', f'/api/admin/support-cases/{case}', token=admin)
    check('Waylo sees it', s == 200 and tag in str(b), s)

    print('\n=== foreign company ===')
    s, b, _ = call('GET', f'/api/partner/organizations/{rival}/support-cases/{case}', token=t['rival'])
    check('foreign company on the case: 404', s == 404, (s, err(b)))
    s, b, _ = call('GET', f'{P}/support-cases/{case}', token=t['rival'])
    check('foreign owner through our org: 403 or 404', s in (403, 404), (s, err(b)))
    s, b, _ = upload(f'/api/partner/organizations/{rival}', case, t['rival'], raw)
    check('foreign company cannot add a photo: 404', s in (403, 404), (s, err(b)))

    print('\n=== 40 photos per case ===')
    small = gps_jpeg()
    sent = 1
    while sent < 40:
        batch = []
        for _ in range(min(6, 40 - sent)):
            s, b, _ = upload(P, case, t['owner'], small)
            if (data(b) or {}).get('id'):
                batch.append(data(b)['id'])
        call('POST', f'{P}/support-cases/{case}/messages', {'body': f'Fotoğraflar {sent + 1}-{sent + len(batch)}', 'photoIds': batch}, t['owner'])
        if not batch:
            break
        sent += len(batch)
    check('40 photos on the case', sent == 40, sent)
    s, b, _ = upload(P, case, t['owner'], small)
    check('the 41st photo is refused with SUPPORT_PHOTO_LIMIT', s in (409, 422) and err(b) == 'SUPPORT_PHOTO_LIMIT', (s, err(b)))

    print('\n=== outcome ===')
    s, b, _ = call('POST', f'/api/admin/support-cases/{case}/outcome', {'outcome': 'SETTLED', 'reason': 'Yarı yarıya anlaşıldı'}, admin)
    check('SETTLED without an amount is refused', s in (400, 422), (s, err(b)))
    s, b, _ = call('POST', f'/api/admin/support-cases/{case}/outcome', {'outcome': 'SETTLED', 'amount': 500, 'currency': 'TRY',
                                                                        'reason': 'Yarı yarıya anlaşıldı'}, admin)
    check('the outcome is recorded', s == 200, (s, err(b)))
    s, b, _ = call('GET', f'/api/me/support-cases/{case}', token=t['cust'])
    check('the customer sees the outcome', s == 200 and ((data(b) or {}).get('outcome') or {}).get('outcome') == 'SETTLED', s)
    call('POST', f"/api/orders/{o['id']}/cancel", None, t['cust'])


def cleanup():
    if case_ids:
        ids = ','.join("'" + c + "'" for c in case_ids)
        for q in (f'DELETE FROM support_message_photos WHERE case_id IN ({ids})',
                  f'DELETE FROM support_messages WHERE case_id IN ({ids})', f'DELETE FROM support_cases WHERE id IN ({ids})'):
            psql('crm_db', q)


if __name__ == '__main__':
    try:
        main()
    finally:
        cleanup()
        co.cleanup()
        if hotel_orgs:
            org_cleanup.delete_org_rows(hotel_orgs)
    failed = [n for n, ok in co.results if not ok]
    print(f"\nRESULT: {len(co.results) - len(failed)} passed, {len(failed)} failed")
    sys.exit(1 if failed else 0)
