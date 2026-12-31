#!/usr/bin/env python3
"""Live acceptance of DECISIONS-3112-CONTRACT.md section 7 (company invoice, group requests, offers, passenger list).
CANLI-KONTROL-51 rows 7.1 to 7.4.

  7.1 company invoice on a hotel order: wrong tax number INVOICE_INVALID (field taxNumber), right VKN stored, saved as the
      profile, the snapshot stays when the profile changes later, locked after payment (INVOICE_LOCKED), the partner sees
      it only for the own paid item, another organization gets 403/404
  7.2 group request with children ages, wheelchair users and contact; wrong values GROUP_REQUEST_INVALID
  7.3 operations: waiting counter, review, offer with lines and total, a second offer replaces the first
      (GROUP_OFFER_REPLACED on the old id), an expired offer (moved in the database) is GROUP_OFFER_EXPIRED,
      accept moves no money (payment rows unchanged), a second accept changes nothing
  7.4 passenger list: 44 rows with 3 wrong ones stores nothing and names the rows, then the 44 right rows are stored as
      ciphertext, answers are masked, the CSV export only for ADMIN; the same reader fills Yolcularım up to 20
Money rule for the hotel order.

  python3 scripts/test-group-requests.py
"""
import base64
import datetime
import importlib.util
import json
import pathlib
import secrets
import sys
import time
import urllib.request
import uuid

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import hotel_helper as hh  # noqa: E402
import money_check  # noqa: E402
import org_cleanup  # noqa: E402
import keep_helper  # noqa: E402

_spec = importlib.util.spec_from_file_location('car_base', HERE / 'test-car-order.py')
co = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(co)
call, check, psql, data, err = co.call, co.check, co.psql, co.data, co.err
hotel_orgs = []
G = '/api/me/group-requests'
A = '/api/admin/group-requests'


def sub(token):
    p = token.split('.')[1]
    return json.loads(base64.urlsafe_b64decode(p + '=' * (-len(p) % 4)))['sub']


def field(b):
    return ((b or {}).get('details') or {}).get('field') or (b or {}).get('field')


def vkn(first9):
    """10 digit Vergi kimlik no with the GİB checksum (same rule as InvoiceRules.validVkn)."""
    s = 0
    for i in range(9):
        t = (int(first9[i]) + 9 - i) % 10
        v = (t * (1 << (9 - i))) % 9
        if t != 0 and v == 0:
            v = 9
        s += v
    return first9 + str((10 - s % 10) % 10)


def tckn(n9):
    d = [int(c) for c in n9]
    d10 = ((d[0] + d[2] + d[4] + d[6] + d[8]) * 7 - (d[1] + d[3] + d[5] + d[7])) % 10
    d11 = (sum(d) + d10) % 10
    return n9 + str(d10) + str(d11)


def passenger_rows(n, wrong=()):
    rows = ['Ad;Soyad;Doğum tarihi;Cinsiyet;T.C. kimlik no;Pasaport no;Uyruk']
    for i in range(n):
        nr = tckn(str(123456780 + i * 11)[:9])
        birth = f'{(i % 27) + 1}.{(i % 12) + 1}.{1960 + i % 40}'
        g = 'K' if i % 2 else 'E'
        if i in wrong:
            kind = wrong.index(i)
            if kind == 0:
                nr = nr[:-1] + str((int(nr[-1]) + 1) % 10)      # broken T.C. checksum
            elif kind == 1:
                birth = '31.2.1990'                                # no such day
            else:
                g = '?'                                            # unknown gender
        rows.append(f'Yolcu{chr(65 + i // 26)}{chr(97 + i % 26)};Test{chr(65 + i % 26)};{birth};{g};{nr};;TR')
    return '\n'.join(rows) + '\n'


def payment_counts(oid_like=None):
    return psql('payment_db', 'SELECT (SELECT count(*) FROM payment_intents)||\'/\'||(SELECT count(*) FROM ledger_entries)')


def part_invoice(t, h):
    print('\n=== 7.1 company invoice ===')
    q = hh.quote(co, t['cust'], h, h['nights'][0], h['nights'][1])
    s, b, _ = call('POST', '/api/orders/package', {'items': [{'vertical': 'HOTEL', 'quoteId': q.get('quoteId')}]}, t['cust'])
    o = data(b) or {}
    oid = o.get('id')
    check('hotel order created', bool(oid), (s, err(b)))
    if not oid:
        return
    co.order_ids.append(oid)
    good = vkn('123456789')
    bad = good[:-1] + str((int(good[-1]) + 1) % 10)
    inv = {'kind': 'COMPANY', 'title': 'Deneme Ltd. Şti.', 'taxOffice': 'Kadıköy', 'taxNumber': bad, 'address': 'Test Cad. 1 İstanbul',
           'email': 'Fatura@Example.test', 'saveForNext': True}
    s, b, _ = call('PUT', f'/api/orders/{oid}/invoice', inv, t['cust'])
    check('wrong tax number: INVOICE_INVALID on taxNumber', s == 422 and err(b) == 'INVOICE_INVALID'
          and field(b) in (None, 'taxNumber') and 'taxNumber' in json.dumps(b), (s, err(b), field(b)))
    s, b, _ = call('PUT', f'/api/orders/{oid}/invoice', dict(inv, taxNumber=good), t['cust'])
    v = data(b) or {}
    check('right VKN stored, e-mail lower case, not locked yet', s == 200 and v.get('taxNumber') == good
          and v.get('email') == 'fatura@example.test' and v.get('locked') is False, (s, err(b), v))
    prof = data(call('GET', '/api/orders/invoice-profile', token=t['cust'])) or {}
    check('saved as the profile for the next time', prof.get('taxNumber') == good, prof)
    s, b, _ = call('PUT', f'/api/orders/{oid}/invoice', dict(inv, taxNumber='1234'), t['stranger'])
    check('another customer cannot set the invoice (404)', s == 404, s)
    s, ib, _ = call('POST', f'/api/payments/orders/{oid}/intent', None, t['cust'])
    s, pb, _ = call('POST', f"/api/payments/intents/{(data(ib) or {}).get('id')}/confirm", {'paymentToken': 'TEST_OK'}, t['cust'])
    check('order paid', s == 200, (s, err(pb)))
    ok, line = money_check.order(t['admin'], oid)
    check('money rule after the payment', ok, line)
    s, b, _ = call('PUT', f'/api/orders/{oid}/invoice', dict(inv, taxNumber=good, title='Başka'), t['cust'])
    check('after payment: INVOICE_LOCKED', s == 422 and err(b) == 'INVOICE_LOCKED', (s, err(b)))
    # a second order changes the profile; the first order keeps its snapshot
    q2 = hh.quote(co, t['cust'], h, h['nights'][1], h['nights'][2])
    s, b2, _ = call('POST', '/api/orders/package', {'items': [{'vertical': 'HOTEL', 'quoteId': q2.get('quoteId')}]}, t['cust'])
    o2 = (data(b2) or {}).get('id')
    if o2:
        co.order_ids.append(o2)
        call('PUT', f'/api/orders/{o2}/invoice', dict(inv, taxNumber=vkn('987654321'), title='Yeni Unvan A.Ş.'), t['cust'])
    first = data(call('GET', f'/api/orders/{oid}/invoice', token=t['cust'])) or {}
    check('the snapshot stays when the profile changes', first.get('title') == 'Deneme Ltd. Şti.' and first.get('taxNumber') == good
          and first.get('locked') is True, first)
    check('the profile has the new data', (data(call('GET', '/api/orders/invoice-profile', token=t['cust'])) or {}).get('title')
          == 'Yeni Unvan A.Ş.')
    item = ((o.get('items') or [{}])[0]).get('id')
    s, b, _ = call('GET', f"/api/partner/organizations/{h['org']}/order-items/{item}/invoice", token=t['partner'])
    check('the partner sees the invoice of the own paid item', s == 200 and (data(b) or {}).get('taxNumber') == good, (s, err(b)))
    s, b, _ = call('GET', f"/api/partner/organizations/{h['org']}/order-items/{item}/invoice", token=t['other'])
    check('a user of another organization cannot read it', s in (403, 404), s)
    item2 = (((data(b2) or {}).get('items') or [{}])[0]).get('id')
    if item2:
        s, b, _ = call('GET', f"/api/partner/organizations/{h['org']}/order-items/{item2}/invoice", token=t['partner'])
        check('an unpaid item shows no invoice to the partner', s in (403, 404, 422), (s, err(b)))
    call('DELETE', '/api/orders/invoice-profile', token=t['cust'])
    check('the profile can be deleted', (data(call('GET', '/api/orders/invoice-profile', token=t['cust'])) or None) is None)


def create_request(tok, **over):
    start = datetime.date.today() + datetime.timedelta(days=30)
    body = {'organizationKind': 'SCHOOL', 'organizationName': 'Deneme Lisesi', 'needs': ['HOTEL', 'BUS'], 'origin': 'Ankara',
            'destination': 'İzmir', 'startDate': start.isoformat(), 'endDate': (start + datetime.timedelta(days=3)).isoformat(),
            'flexibility': 'FEW_DAYS', 'adults': 4, 'childrenAges': [12, 13, 14] + [15] * 37, 'wheelchairUsers': 1,
            'specialNeeds': 'Bir öğrenci tekerlekli sandalye kullanıyor', 'rooms': 12, 'budget': '150000 TL', 'note': 'Kabul testi',
            'contactName': 'Test Öğretmen', 'contactPhone': '+905551112233', 'contactEmail': 'ogretmen@example.test'}
    body.update(over)
    return call('POST', G, body, tok)


def offer(tok, rid, total_lines, valid_days=7):
    return call('POST', f'{A}/{rid}/offers', {'lines': total_lines, 'validUntil': (datetime.date.today()
                + datetime.timedelta(days=valid_days)).isoformat(), 'conditions': 'Ödeme operasyon ekibiyle ayarlanır.'}, tok)


def part_requests(t):
    print('\n=== 7.2 / 7.3 group request and offers ===')
    s, b, _ = create_request(t['cust'], needs=['SPACESHIP'])
    check('unknown need: GROUP_REQUEST_INVALID', s == 422 and err(b) == 'GROUP_REQUEST_INVALID', (s, err(b)))
    s, b, _ = create_request(t['cust'], wheelchairUsers=99)
    check('more wheelchair users than people: GROUP_REQUEST_INVALID', s == 422 and err(b) == 'GROUP_REQUEST_INVALID', (s, err(b)))
    s, b, _ = create_request(t['cust'], childrenAges=[18])
    check('a child of 18: GROUP_REQUEST_INVALID', s == 422 and err(b) == 'GROUP_REQUEST_INVALID', (s, err(b)))
    w0 = (data(call('GET', f'{A}/waiting', token=t['admin'])) or {}).get('count') or 0
    s, b, _ = create_request(t['cust'])
    r = data(b) or {}
    rid = r.get('id')
    check('group request NEW with 44 people', s == 201 and r.get('status') == 'NEW' and r.get('adults') + len(r.get('childrenAges') or []) == 44,
          (s, err(b)))
    check('the customer sees no internal note field', r.get('internalNote') is None)
    w1 = (data(call('GET', f'{A}/waiting', token=t['admin'])) or {}).get('count') or 0
    check('the waiting counter went up by one', w1 == w0 + 1, (w0, w1))
    s, b, _ = call('GET', A, token=t['cust'])
    check('a customer cannot read the operations list', s in (401, 403), s)
    s, b, _ = call('POST', f'{A}/{rid}/review', None, t['admin'])
    check('review: IN_REVIEW', s == 200 and (data(b) or {}).get('status') == 'IN_REVIEW', (s, err(b)))
    call('PUT', f'{A}/{rid}/note', {'internalNote': 'Otel A ile görüşüldü'}, t['admin'])
    mine = data(call('GET', f'{G}/{rid}', token=t['cust'])) or {}
    check('the internal note stays internal', mine.get('internalNote') is None
          and (data(call('GET', f'{A}/{rid}', token=t['admin'])) or {}).get('internalNote') == 'Otel A ile görüşüldü')
    lines = [{'description': '3 gece otel, 12 oda', 'quantity': 36, 'unitPrice': 2500.00, 'vatRate': 10},
             {'description': 'Otobüs Ankara İzmir gidiş dönüş', 'quantity': 44, 'unitPrice': 900.50, 'vatRate': 20}]
    s, b, _ = offer(t['admin'], rid, lines)
    o1 = (data(b) or {}).get('offer') or {}
    check('offer sent: OFFERED, total = sum of lines (unit prices with VAT)', s == 201 and (data(b) or {}).get('status') == 'OFFERED'
          and float(o1.get('total') or 0) == 36 * 2500.00 + 44 * 900.50, (s, err(b), o1.get('total')))
    s, b, _ = offer(t['admin'], rid, [dict(lines[0], unitPrice=12.345)])
    check('a price with three decimals: GROUP_REQUEST_INVALID', s == 422 and err(b) == 'GROUP_REQUEST_INVALID', (s, err(b)))
    s, b, _ = offer(t['admin'], rid, [dict(lines[0], unitPrice=2400.00), lines[1]])
    o2 = (data(b) or {}).get('offer') or {}
    check('a second offer replaces the first', s == 201 and o2.get('id') and o2.get('id') != o1.get('id'), (s, err(b)))
    s, b, _ = call('POST', f'{G}/{rid}/accept', {'offerId': o1.get('id')}, t['cust'])
    check('accepting the old offer: GROUP_OFFER_REPLACED', s == 409 and err(b) == 'GROUP_OFFER_REPLACED', (s, err(b)))
    s, b, _ = call('POST', f'{G}/{rid}/accept', {'offerId': o2.get('id')}, t['stranger'])
    check('another customer cannot accept', s in (403, 404), s)
    # expired: the validity is moved into the past in the database
    psql('crm_db', f"UPDATE group_offers SET valid_until = current_date - 1 WHERE id='{o2.get('id')}'")
    s, b, _ = call('POST', f'{G}/{rid}/accept', {'offerId': o2.get('id')}, t['cust'])
    check('an expired offer: GROUP_OFFER_EXPIRED', s == 409 and err(b) == 'GROUP_OFFER_EXPIRED', (s, err(b)))
    check('the customer view says expired', ((data(call('GET', f'{G}/{rid}', token=t['cust'])) or {}).get('offer') or {}).get('expired') is True)
    psql('crm_db', f"UPDATE group_offers SET valid_until = current_date + 7 WHERE id='{o2.get('id')}'")
    before = payment_counts()
    s, b, _ = call('POST', f'{G}/{rid}/accept', {'offerId': o2.get('id')}, t['cust'])
    check('accept: ACCEPTED', s == 200 and (data(b) or {}).get('status') == 'ACCEPTED', (s, err(b)))
    time.sleep(2)
    check('accept moves no money (payment intents and ledger rows unchanged)', payment_counts() == before, (before, payment_counts()))
    s, b, _ = call('POST', f'{G}/{rid}/accept', {'offerId': o2.get('id')}, t['cust'])
    check('a second accept changes nothing', s == 200 and (data(b) or {}).get('status') == 'ACCEPTED', (s, err(b)))
    s, b, _ = offer(t['admin'], rid, lines)
    check('no new offer on an accepted request: GROUP_REQUEST_STATE', s == 409 and err(b) == 'GROUP_REQUEST_STATE', (s, err(b)))
    return rid


def part_passengers(t, rid):
    print('\n=== 7.4 passenger list ===')
    s, b, _ = create_request(t['cust'])
    other_rid = (data(b) or {}).get('id')
    s, b, _ = call('POST', f'{G}/{other_rid}/passengers', {'text': passenger_rows(2)}, t['cust'])
    check('no list before an accepted offer: GROUP_PASSENGERS_STATE', s == 409 and err(b) == 'GROUP_PASSENGERS_STATE', (s, err(b)))
    wrong = (5, 17, 40)
    s, b, _ = call('POST', f'{G}/{rid}/passengers', {'text': passenger_rows(44, wrong)}, t['cust'])
    c = data(b) or {}
    bad_lines = sorted(r['line'] for r in c.get('rows') or [] if not r.get('ok'))
    check('44 rows with 3 wrong: the wrong rows are named', s == 200 and len(c.get('rows') or []) == 44 and len(bad_lines) == 3,
          (s, err(b), bad_lines))
    check('... and nothing is stored', c.get('saved') is False and psql('crm_db', f"SELECT count(*) FROM group_passengers WHERE request_id='{rid}'") == '0')
    good = passenger_rows(44).encode('cp1254')
    s, b, _ = call('POST', f'{G}/{rid}/passengers', {'contentBase64': base64.b64encode(good).decode(), 'dryRun': True}, t['cust'])
    check('a Windows-1254 file in a dry run: all 44 right, nothing stored', s == 200 and (data(b) or {}).get('saved') is False
          and all(r.get('ok') for r in (data(b) or {}).get('rows') or []), (s, err(b)))
    s, b, _ = call('POST', f'{G}/{rid}/passengers', {'contentBase64': base64.b64encode(good).decode()}, t['cust'])
    c = data(b) or {}
    check('44 right rows are stored', s == 200 and c.get('saved') is True and c.get('count') == 44, (s, err(b), c.get('count')))
    enc = psql('crm_db', f"SELECT payload_enc FROM group_passengers WHERE request_id='{rid}' ORDER BY position LIMIT 1") or ''
    first_tckn = passenger_rows(44).splitlines()[1].split(';')[4]
    check('stored as ciphertext (no name, no T.C. number in the row)', enc and 'YolcuAa' not in enc and first_tckn not in enc, enc[:40])
    lst = data(call('GET', f'{G}/{rid}/passengers', token=t['cust'])) or []
    p0 = lst[0] if lst else {}
    check('the answers are masked: last initial, birth year, identity tail', len(lst) == 44 and len(p0.get('lastInitial') or '') <= 2
          and first_tckn not in json.dumps(lst) and (p0.get('maskedIdentity') or '').endswith(first_tckn[-2:])
          and set(p0) >= {'birthYear'} and 'birthDate' not in p0, p0)
    req = urllib.request.Request(f'{co.BASE}{A}/{rid}/passengers.csv', headers={'Authorization': 'Bearer ' + t['cust']})
    try:
        urllib.request.urlopen(req, timeout=20)
        cust_status = 200
    except urllib.error.HTTPError as e:
        cust_status = e.code
    check('the export is refused for a customer', cust_status in (401, 403), cust_status)
    req = urllib.request.Request(f'{co.BASE}{A}/{rid}/passengers.csv', headers={'Authorization': 'Bearer ' + t['admin']})
    with urllib.request.urlopen(req, timeout=20) as resp:
        full = resp.read().decode('utf-8-sig', 'replace')
        cc = resp.headers.get('Cache-Control', '')
    check('operations export the full list (44 rows, full T.C. number, no-store)', first_tckn in full and full.count('\n') >= 44
          and 'no-store' in cc, (cc, full[:80]))
    delete_after = psql('crm_db', f"SELECT DISTINCT delete_after FROM group_passengers WHERE request_id='{rid}'")
    end = (datetime.date.today() + datetime.timedelta(days=33 + 30)).isoformat()  # last travel day + 30
    check('deleted 30 days after the last travel day', delete_after == end, (delete_after, end))

    print('\n=== 7.4 Yolcularım import up to 20 ===')
    known = int(psql('crm_db', f"SELECT count(*) FROM travellers WHERE customer_id='{sub(t['cust'])}'") or 0)
    s, b, _ = call('POST', '/api/customers/me/travellers/import', {'text': passenger_rows(25)}, t['cust'])
    r = data(b) or {}
    check('import adds up to the limit of 20 and counts the rest', s == 200 and r.get('added') == 20 - known
          and r.get('overLimit') == 25 - (20 - known), (s, err(b), r.get('added'), r.get('overLimit')))
    s, b, _ = call('POST', '/api/customers/me/travellers/import', {'text': passenger_rows(3)}, t['cust'])
    r = data(b) or {}
    check('a second import adds nothing (duplicates or full)', s == 200 and r.get('added') == 0, (s, r))


def main():
    tag = uuid.uuid4().hex[:8]
    u = {k: (f'grp-{k}-{tag}@example.test', 'Gr1' + secrets.token_urlsafe(16)) for k in ('partner', 'other', 'cust', 'stranger')}
    ACCOUNTS.update(u)
    for e, pw in u.values():
        co.register(e, pw)
        psql('auth_db', f"UPDATE users SET email_verified = true WHERE email = '{e}'")
        time.sleep(13)
    t = {k: co.login(e, pw) for k, (e, pw) in u.items()}
    t['admin'] = co.login(co.env_value('WAYLO_BOOTSTRAP_ADMIN_EMAIL'), co.env_value('WAYLO_BOOTSTRAP_ADMIN_PASSWORD'))
    org = hh.make_org(co, t['admin'], t['partner'], 'grp')
    org2 = hh.make_org(co, t['admin'], t['other'], 'grp-other')
    hotel_orgs.extend([org, org2])
    h = hh.make_hotel(co, t['admin'], t['partner'], org, hh.nights_from(45, 3), label='G')
    h['org'] = org
    call('POST', '/api/admin/commission-rates', {'vertical': 'HOTEL', 'supplierOrganizationId': org, 'rate': 0.125}, t['admin'])
    t['_cust_id'] = sub(t['cust'])
    part_invoice(t, h)
    rid = part_requests(t)
    if rid:
        part_passengers(t, rid)
    ok, line = money_check.orders(t['admin'], co.order_ids[:1])  # the second order stays unpaid (invoice profile only)
    check('money rule over the paid order of this run', ok, line)
    state['cust'] = t['_cust_id']


state = {'cust': None}
ACCOUNTS = {}

def cleanup():
    if co.created_emails:
        q = ','.join("'" + e + "'" for e in co.created_emails)
        ids = f'SELECT id FROM customers WHERE email IN ({q})'
        psql('crm_db', f'DELETE FROM group_requests WHERE customer_id IN ({ids}) OR contact_email = \'ogretmen@example.test\' '
                       f'AND organization_name = \'Deneme Lisesi\'')
        psql('crm_db', f'DELETE FROM travellers WHERE customer_id IN ({ids})')
    if co.order_ids:
        psql('package_booking_db', 'DELETE FROM order_invoices WHERE order_id IN (' + ','.join("'" + o + "'" for o in co.order_ids) + ')')
    co.cleanup()
    if hotel_orgs:
        psql('payment_db', 'DELETE FROM commission_rates WHERE supplier_organization_id IN ('
             + ','.join("'" + o + "'" for o in hotel_orgs) + ')')
        org_cleanup.delete_org_rows(hotel_orgs)


if __name__ == '__main__':
    MODS = {'co': co, 'main': globals()}
    if keep_helper.REMOVE is not None:  # --remove TAG: clean what a --keep run left
        kept = keep_helper.restore(__file__, MODS)
        cleanup()
        keep_helper.done(kept)
        sys.exit(0)
    try:
        main()
    finally:
        if keep_helper.KEEP:
            keep_helper.save(__file__, MODS, ACCOUNTS)
        else:
            cleanup()
    failed = [n for n, ok in co.results if not ok]
    print(f"\nRESULT: {len(co.results) - len(failed)} passed, {len(failed)} failed")
    sys.exit(1 if failed else 0)
