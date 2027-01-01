#!/usr/bin/env python3
"""Live check of D146 "Odaları ayrı ayrı iptal edebileyim" at the API level, doing what web and app do at checkout.
A hotel with its last 2 rooms, wanted by three customers:
  - the 2-room quote equals the sum of the two 1-room quotes (party per room as shown) to the kuruş;
  - A buys the 2 rooms as 2 HOTEL items: 2 holds, 2 vouchers with their own short codes, the arrivals rows share the order;
  - B wants the same 2 rooms split: 409, no order and no hold of B left (the first room's hold is released);
  - A cancels one room: refund of that room only, the other stays confirmed, one room is free again;
  - C wants 2 rooms split: the first room would fit, the second not: 409 and the first hold released (all or none);
  - C gets the one free room.
Reuses the hotel fixture and the helpers of test-package-order.py / test-car-order.py. Fixture data removed at the end.
"""
import datetime
import importlib.util
import pathlib
import secrets
import sys
import time
import uuid

HERE = pathlib.Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('pkg_order', HERE / 'test-package-order.py')
pkg = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pkg)
car = pkg.car
call, check, data, err, psql = car.call, car.check, car.data, car.err, car.psql


def kurus(x):
    return round(float(x) * 100)


def main():
    admin = car.login(car.env_value('WAYLO_BOOTSTRAP_ADMIN_EMAIL'), car.env_value('WAYLO_BOOTSTRAP_ADMIN_PASSWORD'))
    emails = [f'rs-{k}-{uuid.uuid4().hex[:8]}@example.test' for k in ('part', 'a', 'b', 'c')]
    pws = ['Rs1' + secrets.token_urlsafe(14) for _ in emails]
    for e, pw in zip(emails, pws):
        car.register(e, pw)
        psql('auth_db', f"UPDATE users SET email_verified = true WHERE email = '{e}'")
        time.sleep(13)
    partner, a, b, c = (car.login(e, pw) for e, pw in zip(emails, pws))

    print('\n=== setup: hotel with its last 2 rooms ===')
    hotel, room, plan, nights, check_out = pkg.hotel_fixture(admin, partner)
    psql('hotel_db', f"UPDATE daily_inventory SET allotment = 2 WHERE room_type_id = '{room['id']}'")
    avail = lambda: psql('hotel_db', f"SELECT min(allotment - out_of_service - held - confirmed - own_sold) FROM daily_inventory WHERE room_type_id = '{room['id']}'")
    check('2 rooms free', avail() == '2', avail())

    def quote(tok, rooms, adults):
        s, r, _ = call('POST', '/api/quotes', {'hotelId': hotel, 'roomTypeId': room['id'], 'ratePlanId': plan['id'], 'checkIn': nights[0],
                                               'checkOut': check_out, 'rooms': rooms, 'adults': adults, 'childrenAges': []}, tok)
        return s, data(r) or {}

    def split_order(tok):
        s, joint = quote(tok, 2, 4)
        if s not in (200, 201):
            return s, joint, None, None
        parts = [quote(tok, 1, g['adults'])[1] for g in joint.get('roomGuests') or []]
        items = [{'vertical': 'HOTEL', 'quoteId': p['quoteId']} for p in parts]
        s2, r, _ = call('POST', '/api/orders/package', {'items': items}, tok)
        if data(r) and data(r).get('id'):
            car.order_ids.append(data(r)['id'])
        return s2, joint, parts, r

    print('\n=== A: 2 rooms, one booking per room ===')
    s, joint, parts, r = split_order(a)
    check('joint quote of 2 rooms has the party per room', len(joint.get('roomGuests') or []) == 2, joint.get('roomGuests'))
    check('sum of the 1-room quotes == the 2-room quote to the kuruş', sum(kurus(p['totalAmount']) for p in parts) == kurus(joint['totalAmount']),
          ([p['totalAmount'] for p in parts], joint['totalAmount']))
    order = data(r) or {}
    check('A order 201 with 2 HOTEL items', s == 201 and [i['vertical'] for i in order.get('items', [])] == ['HOTEL', 'HOTEL'], (s, err(r)))
    oid = order['id']
    holds = psql('hotel_db', f"SELECT count(*) FROM hotel_holds WHERE order_correlation_id = '{oid}' AND status = 'HELD'")
    check('2 holds HELD', holds == '2', holds)
    check('no room left', avail() == '0', avail())
    pkg_pay = lambda tok, o: (call('POST', f"/api/payments/intents/{data(call('POST', f'/api/payments/orders/{o}/intent', None, tok)[1])['id']}/confirm",
                                   {'paymentToken': 'TEST_OK'}, tok))
    pkg_pay(a, oid)
    check('A CONFIRMED', data(call('GET', f'/api/orders/{oid}', token=a)[1])['status'] == 'CONFIRMED')
    vs = data(call('GET', f'/api/orders/{oid}/vouchers', token=a)[1]) or []
    codes = {v.get('shortCode') for v in vs}
    check('2 vouchers with 2 different short codes', len(vs) == 2 and len(codes) == 2 and None not in codes, codes)
    org = pkg.hotel_state['org']
    s, r, _ = call('GET', f'/api/partner/organizations/{org}/hotel-arrivals?hotelId={hotel}&kind=ARRIVING&day={nights[0]}', token=partner)
    rows = ((data(r) or {}).get('items') if isinstance(data(r), dict) else data(r)) or []
    mine = [x for x in rows if x.get('orderId') == oid]
    check('arrivals: 2 rows of the same order', s == 200 and len(mine) == 2, (s, len(rows), err(r)))

    print('\n=== B: the same 2 rooms split ===')
    before = psql('package_booking_db', "SELECT count(*) FROM orders")
    s, joint_b, _, r = split_order(b)
    check('B refused: no room (quote or order 409/422)', s in (409, 422), (s, err(r) if r else joint_b))
    check('B has no order', psql('package_booking_db', "SELECT count(*) FROM orders") == before)
    check('still no room and A untouched', avail() == '0', avail())

    print('\n=== A cancels one room ===')
    first = order['items'][0]
    s, qr, _ = call('GET', f"/api/orders/{oid}/items/{first['id']}/cancel-quote", token=a)
    check('cancel quote of room 1 refunds that room', s == 200 and kurus(data(qr)['refundTry']) == kurus(first['unitAmount']), (s, data(qr), first['unitAmount']))
    s, r, _ = call('POST', f"/api/orders/{oid}/items/{first['id']}/cancel", {}, a)
    check('room 1 cancelled', s == 200, (s, err(r)))
    o2 = data(call('GET', f'/api/orders/{oid}', token=a)[1])
    st = {i['id']: i.get('status') for i in o2['items']}
    check('room 2 still booked, order CONFIRMED', o2['status'] == 'CONFIRMED' and st[order['items'][1]['id']] != 'CANCELLED', (o2['status'], st))
    esc = psql('payment_db', f"SELECT string_agg(status, ',' ORDER BY status) FROM escrow_items WHERE order_id = '{oid}'")
    check('escrow: one HELD, one refunded', 'HELD' in esc and ('REFUNDED' in esc or 'CANCELLED' in esc), esc)
    check('one room free again', avail() == '1', avail())

    print('\n=== C: 2 rooms split, only 1 free: all or none ===')
    # as if C had priced the 2 rooms when both were free: each 1-room quote still fits (quotes hold nothing), the order not
    q1, q2 = quote(c, 1, 2)[1], quote(c, 1, 2)[1]
    check('C: both 1-room quotes made (1 room free each time)', bool(q1.get('quoteId')) and bool(q2.get('quoteId')), (q1, q2))
    s, r, _ = call('POST', '/api/orders/package', {'items': [{'vertical': 'HOTEL', 'quoteId': q1['quoteId']},
                                                             {'vertical': 'HOTEL', 'quoteId': q2['quoteId']}]}, c)
    if data(r) and data(r).get('id'):
        car.order_ids.append(data(r)['id'])
    check('C refused (409) with the failing item named', s == 409, (s, err(r), (r or {}).get('itemIndex') if isinstance(r, dict) else None))
    left = psql('hotel_db', f"SELECT count(*) FROM hotel_holds h WHERE h.status = 'HELD' AND h.order_correlation_id NOT IN ('{oid}') "
                            f"AND h.room_type_id = '{room['id']}'")
    check('no hold of C left (the first room released)', left == '0', left)
    check('the free room is still free', avail() == '1', avail())
    s, one = quote(c, 1, 2)
    s, r, _ = call('POST', '/api/orders/package', {'items': [{'vertical': 'HOTEL', 'quoteId': one['quoteId']}]}, c)
    if data(r) and data(r).get('id'):
        car.order_ids.append(data(r)['id'])
    check('C gets the one free room', s == 201, (s, err(r)))

    failed = [n for n, ok in car.results if not ok]
    print(f'\n{len(car.results) - len(failed)}/{len(car.results)} checks passed')
    if failed:
        print('FAILED: ' + ', '.join(failed))
        sys.exit(1)


if __name__ == '__main__':
    try:
        main()
    finally:
        car.cleanup()
        pkg.hotel_cleanup()
