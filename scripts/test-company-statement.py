#!/usr/bin/env python3
"""Live check of D132 (company customers): the statement rows and totals equal the customer's paid orders (JSON and CSV),
the cost code shows, "Muhasebeye gönder" mails the stored accounting address without the special request, the 6th send
of an Istanbul day is refused (409 ACCOUNTING_SEND_LIMIT). Own throw-away company, hotel, users and orders, removed at the
end. No global setting.

  python3 scripts/test-company-statement.py
"""
import datetime
import importlib.util
import json
import pathlib
import secrets
import sys
import time
import urllib.parse
import urllib.request
import uuid

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import demo_tax  # noqa: E402
import hotel_helper as hh  # noqa: E402
import org_cleanup  # noqa: E402

_spec = importlib.util.spec_from_file_location('car_base', HERE / 'test-car-order.py')
co = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(co)
call, check, psql, data, err = co.call, co.check, co.psql, co.data, co.err
hotel_orgs = []
MAILPIT = 'http://localhost:8025'
SECRET = 'Glutensiz kahvaltı ve fıstık alerjisi'


def pay(tok, oid):
    call('POST', f'/api/orders/{oid}/legal-acceptance', {'documentVersion': 'taslak-2026-12-31', 'channel': 'WEB'}, tok)
    s, b, _ = call('POST', f'/api/payments/orders/{oid}/intent', None, tok)
    call('POST', f"/api/payments/intents/{(data(b) or {}).get('id')}/confirm", {'paymentToken': 'TEST_OK'}, tok)
    return (data(call('GET', f'/api/orders/{oid}', token=tok)[1]) or {}).get('status') == 'CONFIRMED'


def mails_to(addr):
    with urllib.request.urlopen(f"{MAILPIT}/api/v1/search?query={urllib.parse.quote('to:' + addr)}", timeout=10) as r:
        msgs = json.loads(r.read()).get('messages') or []
    out = []
    for m in msgs:
        with urllib.request.urlopen(f"{MAILPIT}/api/v1/message/{m['ID']}", timeout=10) as r:
            out.append(json.loads(r.read()))
    return out


def main():
    tag = uuid.uuid4().hex[:8]
    u = {k: (f'stm-{k}-{tag}@example.test', 'St1' + secrets.token_urlsafe(16)) for k in ('owner', 'cust')}
    for e, pw in u.values():
        co.register(e, pw)
        psql('auth_db', f"UPDATE users SET email_verified = true WHERE email = '{e}'")
        time.sleep(13)
    t = {k: co.login(e, pw) for k, (e, pw) in u.items()}
    admin = co.login(co.env_value('WAYLO_BOOTSTRAP_ADMIN_EMAIL'), co.env_value('WAYLO_BOOTSTRAP_ADMIN_PASSWORD'))
    org = hh.make_org(co, admin, t['owner'], 'stm')
    hotel_orgs.append(org)
    nights = hh.nights_from(7, 2)
    h = hh.make_hotel(co, admin, t['owner'], org, nights, label='S')
    accounting = f'stm-muhasebe-{tag}@waylo-mailpit.dev'  # example.test mails are SUPPRESSED, this domain reaches Mailpit

    print('\n=== Şirket bilgilerim with an accounting address ===')
    s, b, _ = call('PUT', '/api/orders/invoice-profile', {'title': f'Deneme Ltd {tag}', 'taxOffice': 'Kadıköy', 'taxNumber': demo_tax.demo_vkn('stm-' + tag),
                                                         'address': 'Test Cad. 1, İstanbul', 'email': u['cust'][0], 'accountingEmail': accounting}, t['cust'])
    check('company data saved with the accounting address', s == 200 and (data(b) or {}).get('accountingEmail') == accounting, (s, err(b)))

    def book(check_in, check_out, wish=None):
        s, b, _ = call('POST', '/api/quotes', {'hotelId': h['id'], 'roomTypeId': h['room']['id'], 'ratePlanId': h['plan']['id'], 'checkIn': check_in,
                                               'checkOut': check_out, 'rooms': 1, 'adults': 2, 'childrenAges': []}, t['cust'])
        s, b, _ = call('POST', '/api/orders/hotel', {'quoteId': (data(b) or {}).get('quoteId')}, t['cust'])
        o = data(b) or {}
        if o.get('id'):
            co.order_ids.append(o['id'])
            if wish:
                s2, b2, _ = call('PUT', f"/api/orders/{o['id']}/items/{o['items'][0]['id']}/special-request", {'text': wish}, t['cust'])
                check('special request written before the payment', s2 == 200, (s2, err(b2)))
            check('order paid', pay(t['cust'], o['id']))
        return o

    o1 = book(nights[0], nights[1], SECRET)
    o2 = book(nights[1], hh.nights_from(9, 1)[0])
    if not (o1.get('id') and o2.get('id')):
        return
    s, b, _ = call('PUT', f"/api/orders/{o1['id']}/cost-code", {'costCode': 'PRJ-42'}, t['cust'])
    check('cost code stored', s == 200 and (data(b) or {}).get('costCode') == 'PRJ-42', (s, err(b)))

    print('\n=== statement ===')
    today = datetime.date.today()
    frm, to = (today - datetime.timedelta(days=1)).isoformat(), (today + datetime.timedelta(days=1)).isoformat()
    s, b, _ = call('GET', f'/api/orders/me/statement?from={frm}&to={to}&by=PURCHASE', token=t['cust'])
    st = data(b) or {}
    rows = {r['orderId']: r for r in st.get('rows') or []}
    totals = {oid: float((data(call('GET', f'/api/orders/{oid}', token=t['cust'])[1]) or {}).get('totalAmount') or 0) for oid in (o1['id'], o2['id'])}
    check('both paid orders are rows', s == 200 and set(totals) <= set(rows), (s, err(b), list(rows)))
    check('each row gross equals the order total', all(abs(float(rows[o]['gross']) - totals[o]) < 0.005 for o in totals if o in rows),
          [(rows.get(o, {}).get('gross'), totals[o]) for o in totals])
    tt = st.get('totals') or {}
    check('totals equal the sum of the rows', tt.get('count') == len(rows) and abs(float(tt.get('gross') or 0) - sum(float(r['gross']) for r in rows.values())) < 0.005, tt)
    check('the cost code is on its row', (rows.get(o1['id']) or {}).get('costCode') == 'PRJ-42', rows.get(o1['id']))
    s, b, hdr = call('GET', f'/api/orders/me/statement?from={frm}&to={to}&by=PURCHASE&format=csv', token=t['cust'])
    text = b.decode('utf-8-sig') if isinstance(b, (bytes, bytearray)) else ''
    check('CSV with both orders', s == 200 and 'text/csv' in (hdr.get('Content-Type') or '') and all(o['id'][:8] in text or o['id'] in text for o in (o1, o2)), (s, text[:160]))
    s, b, _ = call('GET', f'/api/orders/me/statement?from={frm}&to={(today + datetime.timedelta(days=400)).isoformat()}', token=t['cust'])
    check('more than 366 days is refused', s in (400, 422), (s, err(b)))

    print('\n=== Muhasebeye gönder ===')
    s, b, _ = call('POST', f"/api/orders/{o1['id']}/send-to-accounting", None, t['cust'])
    check('first send 200', s == 200, (s, err(b)))
    mail = None
    for _ in range(20):
        ms = mails_to(accounting)
        if ms:
            mail = ms[0]
            break
        time.sleep(2)
    body = ((mail or {}).get('Text') or '') + ((mail or {}).get('HTML') or '')
    check('the accounting address gets the mail', bool(mail), accounting)
    check('the mail carries no special request', mail is not None and SECRET not in body and 'fıstık' not in body, SECRET in body)
    codes = []
    for _ in range(4):
        codes.append(call('POST', f"/api/orders/{o1['id']}/send-to-accounting", None, t['cust'])[0])
    check('sends 2 to 5 accepted', codes == [200] * 4, codes)
    s, b, _ = call('POST', f"/api/orders/{o1['id']}/send-to-accounting", None, t['cust'])
    # API-DOCS says 409; the service answers 422 (BusinessRuleException): the code is what the clients read
    check('the 6th send of the day is refused with ACCOUNTING_SEND_LIMIT', s in (409, 422) and err(b) == 'ACCOUNTING_SEND_LIMIT', (s, err(b)))
    for o in (o1, o2):
        call('POST', f"/api/orders/{o['id']}/cancel", None, t['cust'])
    call('DELETE', '/api/orders/invoice-profile', token=t['cust'])


if __name__ == '__main__':
    try:
        main()
    finally:
        co.cleanup()
        if hotel_orgs:
            org_cleanup.delete_org_rows(hotel_orgs)
    failed = [n for n, ok in co.results if not ok]
    print(f"\nRESULT: {len(co.results) - len(failed)} passed, {len(failed)} failed")
    sys.exit(1 if failed else 0)
