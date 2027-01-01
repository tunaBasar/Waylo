#!/usr/bin/env python3
"""Live check of D133 (hotel arrivals): an own sale with phone, persons and source; the Waylo arrivals of today and
tomorrow and the departures of the check-out day; the hotel's staff role sees them; a foreign company gets 403/404; the
rows carry no amounts. Own throw-away company, hotel and users, everything removed at the end. No global setting.

  python3 scripts/test-hotel-arrivals.py
"""
import importlib.util
import pathlib
import secrets
import sys
import time
import uuid

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import hotel_helper as hh  # noqa: E402
import org_cleanup  # noqa: E402

_spec = importlib.util.spec_from_file_location('car_base', HERE / 'test-car-order.py')
co = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(co)
call, check, psql, data, err = co.call, co.check, co.psql, co.data, co.err
hotel_orgs = []
MONEY_KEYS = {'unitAmount', 'totalAmount', 'amount', 'price', 'grossAmount', 'netAmount', 'commissionAmount', 'supplierAmount'}


def pay(tok, oid):
    call('POST', f'/api/orders/{oid}/legal-acceptance', {'documentVersion': 'taslak-2026-12-31', 'channel': 'WEB'}, tok)
    s, b, _ = call('POST', f'/api/payments/orders/{oid}/intent', None, tok)
    call('POST', f"/api/payments/intents/{(data(b) or {}).get('id')}/confirm", {'paymentToken': 'TEST_OK'}, tok)


def main():
    tag = uuid.uuid4().hex[:8]
    u = {k: (f'arr-{k}-{tag}@example.test', 'Ar1' + secrets.token_urlsafe(16)) for k in ('owner', 'staff', 'rival', 'cust')}
    for e, pw in u.values():
        co.register(e, pw)
        psql('auth_db', f"UPDATE users SET email_verified = true WHERE email = '{e}'")
        time.sleep(13)
    t = {k: co.login(e, pw) for k, (e, pw) in u.items()}
    admin = co.login(co.env_value('WAYLO_BOOTSTRAP_ADMIN_EMAIL'), co.env_value('WAYLO_BOOTSTRAP_ADMIN_PASSWORD'))
    org = hh.make_org(co, admin, t['owner'], 'arr')
    rival_org = hh.make_org(co, admin, t['rival'], 'arr-rival')
    hotel_orgs.extend([org, rival_org])
    nights = hh.nights_from(1, 2)  # tomorrow and the day after: check-in tomorrow, check-out in 3 days
    h = hh.make_hotel(co, admin, t['owner'], org, nights, label='A')
    s, b, _ = call('POST', f'/api/organizations/{org}/role-grants', {'email': u['staff'][0], 'role': 'HOTEL_STAFF', 'hotelId': h['id']}, t['owner'])
    check('staff role granted for the hotel', s in (200, 201), (s, err(b)))
    t['staff'] = co.login(*u['staff'])  # new token with the role

    print('\n=== own sale with phone, persons and source ===')
    s, b, _ = call('POST', f"/api/hotels/{h['id']}/own-sales", {'roomTypeId': h['room']['id'], 'checkIn': nights[0], 'checkOut': nights[1],
                                                                'rooms': 1, 'guestName': 'Telefon Misafiri', 'guestPhone': '+90 532 123 45 67',
                                                                'persons': 2, 'source': 'PHONE', 'note': 'Girişte öder'}, t['owner'])
    sale = data(b) or {}
    check('own sale saved with phone, persons and source', s == 201 and sale.get('guestPhone') == '+90 532 123 45 67'
          and sale.get('persons') == 2 and sale.get('source') == 'PHONE', (s, err(b), sale))
    s, b, _ = call('POST', f"/api/hotels/{h['id']}/own-sales", {'roomTypeId': h['room']['id'], 'checkIn': nights[0], 'checkOut': nights[1],
                                                                'rooms': 1, 'source': 'FAX'}, t['owner'])
    check('an unknown source is refused (400)', s == 400, (s, err(b)))
    s, b, _ = call('GET', f"/api/hotels/{h['id']}/own-sales?from={nights[0]}&to={nights[1]}", token=t['staff'])
    check('staff lists the own sale with its phone', s == 200 and any(x.get('guestPhone') == '+90 532 123 45 67' for x in data(b) or []), (s, err(b)))

    print('\n=== Waylo arrival tomorrow, departure on the check-out day ===')
    s, b, _ = call('POST', '/api/quotes', {'hotelId': h['id'], 'roomTypeId': h['room']['id'], 'ratePlanId': h['plan']['id'], 'checkIn': nights[0],
                                           'checkOut': hh.nights_from(3, 1)[0], 'rooms': 1, 'adults': 2, 'childrenAges': []}, t['cust'])
    q = data(b) or {}
    s, b, _ = call('POST', '/api/orders/hotel', {'quoteId': q.get('quoteId')}, t['cust'])
    o = data(b) or {}
    check('customer order 201', s == 201 and o.get('id'), (s, err(b)))
    if o.get('id'):
        co.order_ids.append(o['id'])
        pay(t['cust'], o['id'])
    base = f"/api/partner/organizations/{org}/hotel-arrivals?hotelId={h['id']}"
    today = hh.nights_from(0, 1)[0]
    s, b, _ = call('GET', f'{base}&day={nights[0]}&kind=ARRIVING', token=t['staff'])
    rows = (data(b) or {}).get('items') or []
    check('staff: tomorrow lists the arrival', s == 200 and any(r.get('orderId') == o.get('id') for r in rows), (s, err(b), len(rows)))
    check('arrival rows carry no amounts', all(not (MONEY_KEYS & set(r)) for r in rows), [sorted(MONEY_KEYS & set(r)) for r in rows][:1])
    s, b, _ = call('GET', f'{base}&day={today}&kind=ARRIVING', token=t['staff'])
    check('staff: today lists no arrival of this order', s == 200 and not any(r.get('orderId') == o.get('id') for r in (data(b) or {}).get('items') or []), (s, err(b)))
    s, b, _ = call('GET', f"{base}&day={hh.nights_from(3, 1)[0]}&kind=DEPARTING", token=t['staff'])
    check('staff: the check-out day lists the departure', s == 200 and any(r.get('orderId') == o.get('id') for r in (data(b) or {}).get('items') or []), (s, err(b)))
    s, b, _ = call('GET', f'{base}&day={nights[0]}&kind=ARRIVING', token=t['owner'])
    check('owner sees the same list', s == 200 and any(r.get('orderId') == o.get('id') for r in (data(b) or {}).get('items') or []), (s, err(b)))

    print('\n=== foreign company and strangers ===')
    s, b, _ = call('GET', f'{base}&day={nights[0]}&kind=ARRIVING', token=t['rival'])
    check('foreign owner on our list: 403 or 404', s in (403, 404), (s, err(b)))
    s, b, _ = call('GET', f"/api/partner/organizations/{rival_org}/hotel-arrivals?hotelId={h['id']}&day={nights[0]}&kind=ARRIVING", token=t['rival'])
    check('foreign owner through his own org for our hotel: 403 or 404, no rows', s in (403, 404) or not (data(b) or {}).get('items'), (s, err(b)))
    s, b, _ = call('GET', f'{base}&day={nights[0]}&kind=ARRIVING', token=t['cust'])
    check('a customer: 403 or 404', s in (403, 404), (s, err(b)))
    s, b, _ = call('GET', f'{base}&day={nights[0]}&kind=NOPE', token=t['staff'])
    check('an unknown kind is refused (400)', s == 400, (s, err(b)))
    if o.get('id'):
        call('POST', f"/api/orders/{o['id']}/cancel", None, t['cust'])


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
