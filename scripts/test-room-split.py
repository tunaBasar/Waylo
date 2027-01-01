#!/usr/bin/env python3
"""Live check of D146 "Odaları ayrı ayrı iptal edebileyim" at the API level, doing what web and app do at checkout.
A hotel with its last 2 rooms, wanted by three customers:
  - the 2-room quote equals the sum of the two 1-room quotes (party per room as shown) to the kuruş;
  - A buys the 2 rooms as 2 HOTEL items: 2 holds, 2 vouchers with their own short codes, the arrivals rows share the order;
  - B wants the same 2 rooms split: 409, no order and no hold of B left (the first room's hold is released);
  - A cancels one room: refund of that room only, the other stays confirmed, one room is free again;
  - C wants 2 rooms split: the first room would fit, the second not: 409 and the first hold released (all or none);
  - C gets the one free room.
Case rooms-and-tour (--case rooms-and-tour): two split rooms and a TOUR item in one package order: the item limit
(11 items refused), a TUR promo only on the tour, one payment for all, one room cancelled while the other room and the
tour stay, and the money of the order equal to the ledger (money_check) after each step.
Run: python3 scripts/test-room-split.py [--case cancel-rooms|rooms-and-tour|all] (default all).
Reuses the hotel fixture and the helpers of test-package-order.py / test-car-order.py. Fixture data removed at the end.
"""
import argparse
import datetime
import types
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


def main(case='all'):
    if case in ('cancel-rooms', 'all'):
        cancel_rooms()
    if case in ('rooms-and-tour', 'all'):
        rooms_and_tour()
    failed = [n for n, ok in results() if not ok]
    print(f'\n{len(results()) - len(failed)}/{len(results())} checks passed')
    if failed:
        print('FAILED: ' + ', '.join(failed))
        sys.exit(1)


TOURS = None
HOTELS = []  # every hotel fixture of the run (hotel_fixture keeps only the last in pkg.hotel_state)


def tours():
    """test-tours.py as a module (agency, published tour, departures, cleanup), loaded only for the tour case."""
    global TOURS
    if TOURS is None:
        sp = importlib.util.spec_from_file_location('tours_mod', HERE / 'test-tours.py')
        TOURS = importlib.util.module_from_spec(sp)
        sp.loader.exec_module(TOURS)
    return TOURS


def results():
    return list(car.results) + (list(TOURS.co.results) if TOURS else [])


def rooms_and_tour():
    print('\n=== rooms-and-tour: two split rooms and a tour in one order ===')
    tr = tours()
    admin = car.login(car.env_value('WAYLO_BOOTSTRAP_ADMIN_EMAIL'), car.env_value('WAYLO_BOOTSTRAP_ADMIN_PASSWORD'))
    emails = {k: (f'rt-{k}-{uuid.uuid4().hex[:8]}@example.test', 'Rt1' + secrets.token_urlsafe(14)) for k in ('agency', 'a', 'part', 'cust')}
    for e, pw in emails.values():
        tr.co.register(e, pw)
        psql('auth_db', f"UPDATE users SET email_verified = true WHERE email = '{e}'")
        time.sleep(13)
    tok = {k: tr.co.login(e, pw) for k, (e, pw) in emails.items()}
    tok['admin'] = admin
    f = types.SimpleNamespace(tok=tok, admin=admin, org=None, P=None)
    if not (tr.part_agency(f) and tr.part_tour(f)):
        check('tour fixture ready', False)
        return
    partner, cust = tok['part'], tok['cust']
    hotel, room, plan, nights, check_out = pkg.hotel_fixture(admin, partner)
    HOTELS.append(dict(pkg.hotel_state))

    def quote(rooms, adults):
        return data(call('POST', '/api/quotes', {'hotelId': hotel, 'roomTypeId': room['id'], 'ratePlanId': plan['id'], 'checkIn': nights[0],
                                                  'checkOut': check_out, 'rooms': rooms, 'adults': adults, 'childrenAges': []}, cust)[1]) or {}
    joint = quote(2, 4)
    parts = [quote(1, g['adults']) for g in joint.get('roomGuests') or []]
    check('rooms: 1-room quotes sum to the 2-room quote', len(parts) == 2 and sum(kurus(p['totalAmount']) for p in parts) == kurus(joint['totalAmount']),
          (joint.get('totalAmount'), [p.get('totalAmount') for p in parts]))
    rooms = [{'vertical': 'HOTEL', 'quoteId': p['quoteId']} for p in parts]
    tour = tr.tour_item(f.dep_cancel, [tr.adult('Deniz')])

    s, r, _ = call('POST', '/api/orders/package', {'items': rooms * 5 + [tour]}, cust)
    check('item limit: 11 items refused (400), no order', s == 400, (s, err(r)))

    now = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=3))).replace(tzinfo=None)
    iso = lambda d: d.strftime('%Y-%m-%dT%H:%M:%S')
    code = 'RT' + secrets.token_hex(3).upper()
    s, b, _ = call('POST', '/api/admin/campaigns', {'name': 'test-room-split ' + code, 'vertical': 'TUR', 'scopeOrgId': f.org,
                                                    'discountType': 'PERCENTAGE', 'discountValue': 10,
                                                    'startAt': iso(now - datetime.timedelta(hours=1)), 'endAt': iso(now + datetime.timedelta(days=2)),
                                                    'fundedBy': 'PLATFORM', 'description': 'test-room-split'}, admin)
    cid = (data(b) or (b if isinstance(b, dict) else {}) or {}).get('id')
    if cid:
        tr.campaigns.append(cid)
    s2, b2, _ = call('POST', '/api/admin/promo-codes', {'campaignId': cid, 'codes': [
        {'code': code, 'validFrom': iso(now - datetime.timedelta(hours=1)), 'validUntil': iso(now + datetime.timedelta(days=2))}]}, admin)
    check('TUR promo code created', s in (200, 201) and s2 in (200, 201), (s, s2, err(b2), b2 if s2 >= 400 else None))

    s, r, _ = call('POST', '/api/orders/package', {'items': rooms + [tour], 'promoCode': code}, cust)
    o = data(r) or {}
    if o.get('id'):
        car.order_ids.append(o['id'])
    its = o.get('items') or []
    check('one order: HOTEL, HOTEL, TOUR', s == 201 and [i['vertical'] for i in its] == ['HOTEL', 'HOTEL', 'TOUR'], (s, err(r)))
    if s != 201:
        return
    oid = o['id']
    hotel_items, tour_it = its[:2], its[2]
    money_of = lambda i: kurus(i.get('subtotal') if i.get('subtotal') is not None else i['unitAmount'])
    room_sum = sum(kurus(i.get('grossAmount') or i['unitAmount']) for i in hotel_items)
    check('rooms keep their quoted price (the TUR promo does not touch them)', room_sum == kurus(joint['totalAmount'])
          and all(kurus(i.get('discountAmount') or 0) == 0 for i in hotel_items), (room_sum, joint['totalAmount']))
    check('the promo is on the tour', kurus(tour_it.get('discountAmount') or 0) > 0, (tour_it.get('grossAmount'), tour_it.get('discountAmount')))
    check('order total = sum of the items', kurus(o['totalAmount']) == sum(money_of(i) for i in its),
          (o['totalAmount'], [(i['vertical'], i.get('grossAmount'), i.get('discountAmount'), i.get('subtotal')) for i in its]))
    s, r, _ = call('POST', f'/api/payments/orders/{oid}/intent', None, cust)
    intent = data(r) or {}
    check('one payment intent for the whole order', s in (200, 201) and kurus(intent.get('amount') or 0) == kurus(o['totalAmount']), (s, err(r), intent.get('amount')))
    s, r, _ = call('POST', f"/api/payments/intents/{intent.get('id')}/confirm", {'paymentToken': 'TEST_OK'}, cust)
    check('paid, order CONFIRMED', s == 200 and data(call('GET', f'/api/orders/{oid}', token=cust)[1])['status'] == 'CONFIRMED', (s, err(r)))
    tr.paid_ids.append(oid)
    esc = psql('payment_db', f"SELECT string_agg(vertical||':'||status, ',' ORDER BY vertical, status) FROM escrow_items WHERE order_id = '{oid}'")
    check('three escrow items HELD (2 HOTEL, TOUR)', esc == 'HOTEL:HELD,HOTEL:HELD,TOUR:HELD', esc)
    ok, line = tr.money_check.order(admin, oid)
    check('money after the payment equals the ledger', ok, line)

    first = hotel_items[0]
    s, qr, _ = call('GET', f"/api/orders/{oid}/items/{first['id']}/cancel-quote", token=cust)
    refund = (data(qr) or {}).get('refundTry')
    s, r, _ = call('POST', f"/api/orders/{oid}/items/{first['id']}/cancel", {}, cust)
    check('one room cancelled', s == 200, (s, err(r)))
    o2 = data(call('GET', f'/api/orders/{oid}', token=cust)[1]) or {}
    st = {i['id']: i.get('status') for i in o2.get('items') or []}
    check('the other room and the tour stay, order CONFIRMED', o2.get('status') == 'CONFIRMED'
          and st.get(hotel_items[1]['id']) != 'CANCELLED' and st.get(tour_it['id']) != 'CANCELLED', (o2.get('status'), st))
    check('refund = that room as paid', refund is not None and kurus(refund) == money_of(first), (refund, first.get('subtotal')))
    esc = psql('payment_db', f"SELECT string_agg(vertical||':'||status, ',' ORDER BY vertical, status) FROM escrow_items WHERE order_id = '{oid}'")
    check('escrow: one room refunded, the other room and the tour held', esc.count('HELD') == 2 and 'TOUR:HELD' in esc, esc)
    ok, line = tr.money_check.order(admin, oid)
    check('money after the room cancel equals the ledger', ok, line)


def cancel_rooms():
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
    HOTELS.append(dict(pkg.hotel_state))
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


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--case', choices=['cancel-rooms', 'rooms-and-tour', 'all'], default='all')
    try:
        main(ap.parse_args().case)
    finally:
        if TOURS:
            TOURS.cleanup()
        car.cleanup()
        for h in HOTELS:
            pkg.hotel_state.update(h)
            pkg.hotel_cleanup()
