#!/usr/bin/env python3
"""Live acceptance test for the child fare on Waylo's own flights (FLIGHT-CHILDREN-CONTRACT.md 8, D124).

A fresh INTERNAL flight (seats 1.699,00 TL), own throw-away users, money_check after every money step:
 1. Search 2 adults + child 8 + teen 15 + infant 1: totalAmount = adult fare, childFare = 75 % HALF_UP per child,
    groupTotal = 2 x adult + 2 x child; an adults-only search still carries childFare, the calendar stays the adult fare.
 2. Package order with that party: 4 seated items (amounts ADULT, ADULT, CHILD, CHILD), the infant on its
    adult's item, no hold for the infant; order total = items + service fee per seated passenger.
 3. Payment, money rule; cancel with a full refund of the paid amount (fee rule as the flight order), money rule.
 4. A split order (adult + child) paid by owner and friend, money rule.
 5. An adult typed as a child (born 36 years ago): 422 PASSENGER_AGE_MISMATCH, no order, every seat free again.
 6. The internal hold directly: unknown passengerType 422, INFANT 422, no passengerType = adult fare.

Needs FLIGHT_SELLER_ORGANIZATION_ID on package-booking already (never restarts anything). Credentials never printed.
Everything it created is removed at the end (users, orders, payments, flight, seats).
"""
import base64
import datetime
import importlib.util
import json
import pathlib
import secrets
import sys
import uuid
from decimal import Decimal, ROUND_HALF_UP

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import money_check  # noqa: E402
import service_token  # noqa: E402
import split_helper  # noqa: E402
from passenger_identity import flight_identity  # noqa: E402

spec = importlib.util.spec_from_file_location('flight_order', HERE / 'test-flight-order.py')
fo = importlib.util.module_from_spec(spec)
spec.loader.exec_module(fo)
call, check, data, err, psql = fo.call, fo.check, fo.data, fo.err, fo.psql

ADULT_FARE = Decimal('1699.00')
PERCENT = Decimal(fo.env_value('WAYLO_FLIGHT_CHILD_FARE_PERCENT') or '75')
CHILD_FARE = (ADULT_FARE * PERCENT / 100).quantize(Decimal('0.01'), ROUND_HALF_UP)  # 1274.25 at 75 %
AGE_TEXT = 'Yolcunun yaşı seçtiğiniz yolcu türüne uymuyor.'


def d(v):
    return Decimal(str(v if v is not None else 0)).quantize(Decimal('0.01'))


def jwt_sub(token):
    p = token.split('.')[1]
    return json.loads(base64.urlsafe_b64decode(p + '=' * (-len(p) % 4)))['sub']


def born_aged(travel, years):
    """A birth date that is `years` old on the travel date (half a year past the birthday)."""
    t = datetime.date.fromisoformat(travel)
    return (t.replace(year=t.year - years) - datetime.timedelta(days=180)).isoformat()


def money(admin, oid, label):
    ok, line = money_check.order(admin, oid)
    check(f'money rule after {label}', ok, line)
    print(f'  {line}')


def search(date, adults, children=(), infants=()):
    q = f'/api/flight-offers?from=IST&to=ESB&date={date}&adults={adults}'
    if children:
        q += '&childAges=' + ','.join(map(str, children))
    if infants:
        q += '&infantAges=' + ','.join(map(str, infants))
    s, b = call('GET', q)
    return s, [o for o in (b.get('data') or []) if o['flightNumber'] in fo.flight_numbers]


def person(first, ptype, date=None, age=None, infant_of=None):
    p = {'firstName': first, 'lastName': 'Çocukfiyat', 'type': ptype, **flight_identity(), 'nationality': 'TR'}
    if age is not None:
        p['birthDate'] = born_aged(date, age)
    if infant_of is not None:
        p['infantOf'] = infant_of
    return p


def free_seats(fno):
    return int(psql('flight_seat_inventory_db',
                    f"SELECT count(*) FROM flight_seats WHERE flight_number='{fno}' AND is_available") or -1)


def main():
    admin_email, admin_pw = fo.env_value('WAYLO_BOOTSTRAP_ADMIN_EMAIL'), fo.env_value('WAYLO_BOOTSTRAP_ADMIN_PASSWORD')
    seller = fo.container_env('waylo-package-booking-service', 'FLIGHT_SELLER_ORGANIZATION_ID')
    if not seller:
        sys.exit('package-booking has no FLIGHT_SELLER_ORGANIZATION_ID: run scripts/test-flight-order.py once first')
    sfx = uuid.uuid4().hex[:10]
    owner, friend = f'cf-own-{sfx}@example.test', f'cf-frn-{sfx}@example.test'
    pws = {e: 'Pw1' + secrets.token_urlsafe(16) for e in (owner, friend)}
    for e in (owner, friend):
        fo.register(e, pws[e])
    admin = fo.login(admin_email, admin_pw)
    t_own, t_frn = fo.login(owner, pws[owner]), fo.login(friend, pws[friend])

    print('\n=== setup: a fresh INTERNAL flight, 12 economy seats at 1.699,00 TL ===')
    fno = 'WC' + str(secrets.randbelow(9000) + 1000)
    fo.flight_numbers.append(fno)
    dep = (datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(days=5)).replace(
        hour=9, minute=30, second=0, microsecond=0)
    arr = dep + datetime.timedelta(hours=1, minutes=5)
    s, _ = call('POST', '/api/flights', {'flightNumber': fno, 'departureAirportCode': 'IST', 'arrivalAirportCode': 'ESB',
                                         'airline': 'Waylo Test Air', 'departureTime': dep.isoformat().replace('+00:00', 'Z'),
                                         'arrivalTime': arr.isoformat().replace('+00:00', 'Z')}, admin)
    check('admin created flight', s == 201, s)
    s, _ = call('POST', '/api/seat-inventory/seats/bulk', {'flightNumber': fno, 'seatType': 'ECONOMY', 'price': float(ADULT_FARE),
                                                           'fromRow': 1, 'toRow': 2, 'letters': 'ABCDEF'}, admin)
    check('admin created 12 seats', s == 201, s)
    date = dep.astimezone(datetime.timezone(datetime.timedelta(hours=3))).strftime('%Y-%m-%d')
    fee = 0.0
    s, fb = call('GET', '/api/service-fees/FLIGHT')
    if s == 200 and fb.get('enabled'):
        fee = float(fb.get('amount') or 0)
    print(f'  child fare expected {CHILD_FARE} at {PERCENT} %, service fee per seated passenger {fee}')

    print('\n=== 1. search ===')
    s, offers = search(date, 2, (8, 15), (1,))
    check('family search 200 with the new flight', s == 200 and len(offers) == 1, (s, offers))
    if not offers:
        return
    o = offers[0]
    check('totalAmount stays the adult fare', d(o['totalAmount']) == ADULT_FARE, o.get('totalAmount'))
    check(f'childFare = {CHILD_FARE}', d(o.get('childFare')) == CHILD_FARE, o.get('childFare'))
    group = 2 * ADULT_FARE + 2 * CHILD_FARE
    check(f'groupTotal = 2 x adult + 2 x child = {group} (infant free)', d(o['groupTotal']) == group, o.get('groupTotal'))
    check('counts 2 / 2 / 1', (o['adults'], o['children'], o['infants']) == (2, 2, 1), (o['adults'], o['children'], o['infants']))
    s, solo = search(date, 1)
    check('adults-only offer still carries childFare', solo and d(solo[0].get('childFare')) == CHILD_FARE,
          solo and solo[0].get('childFare'))
    s, b = call('GET', f'/api/flight-offers/calendar?from=IST&to=ESB&date={date}&adults=1&childAges=8')
    days = data((s, b)) or (b if isinstance(b, list) else [])
    day = next((x for x in (days.get('days') if isinstance(days, dict) else days) or [] if x.get('date') == date), None)
    check('calendar keeps the adult fare per seat', day is None or day.get('minPrice') is None
          or d(day['minPrice']) <= ADULT_FARE, day)

    print('\n=== 2. package order: 2 adults, child 8, teen 15, infant 1 ===')
    party = [person('Ayşe', 'ADULT'), person('Mehmet', 'ADULT'), person('Can', 'CHILD', date, 8),
             person('Ece', 'CHILD', date, 15), person('Bebek', 'INFANT', date, 1, 0)]
    s, b = call('POST', '/api/orders/package', {'items': [{'vertical': 'FLIGHT', 'offerId': o['offerId'],
                                                           'flightPassengers': party}]}, t_own)
    check('family order 201', s == 201, (s, err((s, b)), str(b)[:300]))
    order = data((s, b))
    if not order:
        return
    fo.order_ids.append(order['id'])
    items = order['items']
    amounts = [d(i.get('grossAmount') or i.get('unitAmount')) for i in items]
    check('4 seated items: adult, adult, child, child amounts', amounts == [ADULT_FARE, ADULT_FARE, CHILD_FARE, CHILD_FARE],
          amounts)
    holds = psql('flight_seat_inventory_db', f"SELECT count(*)||'|'||coalesce(sum(total_amount),0) FROM seat_holds "
                                             f"WHERE order_correlation_id='{order['id']}'")
    check(f'4 holds, sum {group} (no hold for the infant)', holds == f'4|{group}', holds)
    infant_on = [i for i in items if any(p.get('type') == 'INFANT' for p in ((i.get('flight') or {}).get('passengers') or []))]
    check('the infant is written on its adult item', len(infant_on) == 1, [i.get('flight') for i in items])
    expect_total = group + d(fee * 4)
    check(f'order total = {expect_total} (fee per seated passenger)', d(order['totalAmount']) == expect_total, order['totalAmount'])

    print('\n=== 3. payment, money rule, cancel with full refund ===')
    ps, pb, intent = fo.pay(order['id'], t_own)
    check('payment AUTHORIZED', ps == 200 and intent and intent.get('status') == 'AUTHORIZED', (ps, err((ps, pb))))
    money(admin, order['id'], 'payment')
    esc = psql('payment_db', f"SELECT string_agg(charged_amount::text, ',') FROM escrow_items WHERE order_id='{order['id']}' "
                             f"AND vertical='FLIGHT'")
    got = sorted(d(x) for x in (esc or '').split(',') if x)
    check('escrow per item follows the item amount', got == sorted([CHILD_FARE, CHILD_FARE, ADULT_FARE, ADULT_FARE]), esc)
    s, b = call('POST', f"/api/orders/{order['id']}/cancel", None, t_own)
    check('cancel paid order 200', s == 200 and data((s, b))['status'] == 'CANCELLED', (s, err((s, b))))
    refunded = psql('package_booking_db', f"SELECT coalesce(sum(refund_amount),0) FROM order_items WHERE order_id='{order['id']}'")
    check(f'items refunded in full ({group})', d(refunded) == group, refunded)
    money(admin, order['id'], 'cancel')
    check('all 12 seats free again', free_seats(fno) == 12, free_seats(fno))

    print('\n=== 4. split order: adult + child 8, owner and friend pay ===')
    check('owner and friend are friends', split_helper.make_friends(t_own, t_frn, friend))
    s, offers = search(date, 1, (8,))
    o2 = offers[0] if offers else None
    check('1 + 1 offer groupTotal = adult + child', o2 and d(o2['groupTotal']) == ADULT_FARE + CHILD_FARE, o2)
    if o2:
        s, b = call('POST', '/api/orders/package', {'items': [{'vertical': 'FLIGHT', 'offerId': o2['offerId'],
                    'flightPassengers': [person('Ayşe', 'ADULT'), person('Can', 'CHILD', date, 8)]}]}, t_own)
        check('split order 201', s == 201, (s, err((s, b))))
        so = data((s, b))
        if so:
            fo.order_ids.append(so['id'])
            check('split order items adult + child', [d(i.get('grossAmount') or i.get('unitAmount')) for i in so['items']]
                  == [ADULT_FARE, CHILD_FARE], so['items'])
            ok, view = split_helper.split_and_pay(t_own, t_frn, jwt_sub(t_frn), so['id'])
            check('both shares paid', ok, view)
            shares = sum(d(x.get('amount')) for x in ((view or {}).get('shares') or []))
            check('shares add up to the order total', shares == d(so['totalAmount']), (shares, so['totalAmount']))
            money(admin, so['id'], 'split payment')

    print('\n=== 5. an adult typed as a child is refused, every hold released ===')
    before = free_seats(fno)
    orders_before = psql('package_booking_db', f"SELECT count(*) FROM orders WHERE customer_id='{jwt_sub(t_own)}'")
    s, offers = search(date, 1, (8, 8))
    if offers:
        s, b = call('POST', '/api/orders/package', {'items': [{'vertical': 'FLIGHT', 'offerId': offers[0]['offerId'],
                    'flightPassengers': [person('Ayşe', 'ADULT'), person('Can', 'CHILD', date, 8),
                                         person('Veli', 'CHILD', date, 36)]}]}, t_own)
        check('422 PASSENGER_AGE_MISMATCH', s == 422 and err((s, b)) == 'PASSENGER_AGE_MISMATCH', (s, err((s, b))))
        check('Turkish text', AGE_TEXT in json.dumps(b, ensure_ascii=False), b.get('message'))
    check('no order written', psql('package_booking_db', f"SELECT count(*) FROM orders WHERE customer_id='{jwt_sub(t_own)}'")
          == orders_before)
    check('every seat of that try free again', free_seats(fno) == before, (before, free_seats(fno)))

    print('\n=== 6. the internal hold: type rules ===')
    def tok():  # a signed service token is single use (replay = 401): a fresh one per call
        return service_token.headers('package-booking-service', 'flight-seat-inventory-service')

    s, offers = search(date, 1)
    base = {'offerId': offers[0]['offerId'], 'passengerFirstName': 'Ali', 'passengerLastName': 'Deneme',
            'principalUserId': jwt_sub(t_own), 'orderCorrelationId': 'cf-' + sfx, 'nationality': 'TR', **flight_identity()}
    for t, code in (('TEEN', 'INVALID_PASSENGER_TYPE'), ('INFANT', 'INFANT_TAKES_NO_SEAT')):
        s, b = call('POST', '/internal/flight-holds', {**base, 'idempotencyKey': f'cf-{sfx}-{t}', 'passengerType': t},
                    base=fo.SEATS_DIRECT, headers=tok())
        check(f'passengerType {t}: 422 {code}', s == 422 and b.get('error') == code, (s, b.get('error')))
    s, b = call('POST', '/internal/flight-holds', {**base, 'idempotencyKey': f'cf-{sfx}-none'}, base=fo.SEATS_DIRECT, headers=tok())
    h = data((s, b)) or {}
    check('no passengerType (old package-booking): adult fare', s == 200 and d(h.get('totalAmount')) == ADULT_FARE,
          (s, b.get('error'), h.get('totalAmount')))
    if h.get('holdId'):
        call('POST', f"/internal/flight-holds/{h['holdId']}/release", None, base=fo.SEATS_DIRECT, headers=tok())
    check('only the 2 seats of the paid split order stay taken', free_seats(fno) == 10, free_seats(fno))

    failed = [n for n, ok in fo.results if not ok]
    print(f'\n{len(fo.results) - len(failed)}/{len(fo.results)} checks passed')
    if failed:
        print('FAILED: ' + ', '.join(failed))
        sys.exit(1)


def cleanup_extra():
    """Rows a paid and a split order write today that fo.cleanup does not know (run before it: FKs to orders and customers)."""
    if fo.order_ids:
        ids = ','.join("'" + o + "'" for o in fo.order_ids)
        psql('package_booking_db', f'DELETE FROM order_legal_acceptances WHERE order_id IN ({ids})')
        psql('package_booking_db', f'DELETE FROM order_invoices WHERE order_id IN ({ids})')
        psql('payment_db', f'DELETE FROM payment_reconciliations WHERE order_id IN ({ids})')
        psql('pricing_db', f'DELETE FROM promo_reservations WHERE order_id IN ({ids})')
        psql('crm_db', f'DELETE FROM loyalty_transactions WHERE order_id IN ({ids})')
    if fo.created_emails:
        q = ','.join("'" + e + "'" for e in fo.created_emails)
        users = f'SELECT id FROM customers WHERE email IN ({q})'
        psql('crm_db', f'DELETE FROM friendships WHERE requester_id IN ({users}) OR addressee_id IN ({users})')
        psql('crm_db', f'DELETE FROM loyalty_transactions WHERE customer_id IN ({users})')
        uids = psql('auth_db', f'SELECT id FROM users WHERE email IN ({q})').split()
        if uids:
            u = ','.join("'" + x + "'" for x in uids)
            psql('package_booking_db', f'DELETE FROM customer_invoice_profiles WHERE customer_id IN ({u})')
            psql('payment_db', f'DELETE FROM payments WHERE customer_id IN ({u})')
            psql('notification_db', f'DELETE FROM notifications WHERE customer_id IN ({u}) OR recipient IN ({q})')
            psql('notification_db', f'DELETE FROM device_tokens WHERE user_id IN ({u})')


if __name__ == '__main__':
    try:
        main()
    finally:
        psql('flight_seat_inventory_db', "DELETE FROM seat_holds WHERE order_correlation_id LIKE 'cf-%'")
        cleanup_extra()
        fo.cleanup()
