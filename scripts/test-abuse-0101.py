#!/usr/bin/env python3
"""Abuse checks of 01.01.2027: a dishonest customer tries to get money, seats or data on our own test stack.

Only own throw-away users and an own INTERNAL flight; nothing of demo companies or personas is touched. No login or code
guessing and no mass requests (those are read in the code, see the report). Probes:

  A  last seat: one free seat, several parallel orders of two customers: exactly one order gets it
  B  double cancel: five parallel cancels of one paid order: one cancel, the fare refunded once, money balanced
  C  pay and cancel at the same moment: the order ends consistent (paid and held, or cancelled with nothing kept)
  D  amounts sent by the client (totalAmount, amount, price) are ignored, the order costs the server price
  E  gateway: /internal and actuator from outside, X-User-* headers sent by the client
  F  loyalty points spent twice in parallel (two orders at once with all points): at most one hold
  G  cancel twice in a row after the refund: no second refund

Clean-up: users, orders with payments and ledger rows (trigger back on loudly), flight and seats. denge.py at the end.

  python3 scripts/test-abuse-0101.py
"""
import concurrent.futures
import datetime
import importlib.util
import pathlib
import secrets
import subprocess
import sys
import uuid
from decimal import Decimal

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import money_check  # noqa: E402
from passenger_identity import flight_identity  # noqa: E402

spec = importlib.util.spec_from_file_location('flight_order', HERE / 'test-flight-order.py')
fo = importlib.util.module_from_spec(spec)
spec.loader.exec_module(fo)
call, check, data, err, psql = fo.call, fo.check, fo.data, fo.err, fo.psql

FARE = Decimal('1000.00')


def d(v):
    return Decimal(str(v if v is not None else 0)).quantize(Decimal('0.01'))


def new_flight(admin, seats):
    fno = 'AB' + str(secrets.randbelow(9000) + 1000)
    fo.flight_numbers.append(fno)
    dep = (datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(days=9)).replace(hour=9, minute=0, second=0, microsecond=0)
    arr = dep + datetime.timedelta(hours=1)
    s, _ = call('POST', '/api/flights', {'flightNumber': fno, 'departureAirportCode': 'IST', 'arrivalAirportCode': 'ESB',
                                         'airline': 'Abuse Test Air', 'departureTime': dep.isoformat().replace('+00:00', 'Z'),
                                         'arrivalTime': arr.isoformat().replace('+00:00', 'Z')}, admin)
    check(f'flight {fno} created', s == 201, s)
    letters = 'ABCDEF'[:seats] if seats <= 6 else 'ABCDEF'
    s, _ = call('POST', '/api/seat-inventory/seats/bulk', {'flightNumber': fno, 'seatType': 'ECONOMY', 'price': float(FARE),
                                                           'fromRow': 1, 'toRow': 1 if seats <= 6 else 2, 'letters': letters}, admin)
    check(f'{seats} seats', s == 201, s)
    date = (dep + datetime.timedelta(hours=3)).strftime('%Y-%m-%d')
    s, b = call('GET', f'/api/flight-offers?from=IST&to=ESB&date={date}&adults=1')
    offer = next(o for o in (b.get('data') or []) if o['flightNumber'] == fno)
    return fno, offer


def order_flight(token, offer, first='Ali', extra=None):
    body = {'offerId': offer['offerId'], 'passengerFirstName': first, 'passengerLastName': 'Deneme', **flight_identity(),
            'nationality': 'TR', **(extra or {})}
    return call('POST', '/api/orders/flight', body, token)


def intent_of(order_id, token):
    s, b = call('POST', f'/api/payments/orders/{order_id}/intent', None, token)
    return (data((s, b)) or {}).get('id')


def confirm(intent_id, token):
    return call('POST', f'/api/payments/intents/{intent_id}/confirm', {'paymentToken': 'TEST_OK'}, token)


def money(admin, oid, label):
    ok, line = money_check.order(admin, oid)
    check(f'money rule: {label}', ok, line)


def parallel(fns):
    with concurrent.futures.ThreadPoolExecutor(max_workers=len(fns)) as ex:
        return [f.result() for f in [ex.submit(fn) for fn in fns]]


def main():
    admin = fo.login(fo.env_value('WAYLO_BOOTSTRAP_ADMIN_EMAIL'), fo.env_value('WAYLO_BOOTSTRAP_ADMIN_PASSWORD'))
    if not fo.container_env('waylo-package-booking-service', 'FLIGHT_SELLER_ORGANIZATION_ID'):
        sys.exit('package-booking has no flight seller organization')
    sfx = uuid.uuid4().hex[:8]
    emails = [f'abuse-a-{sfx}@example.test', f'abuse-b-{sfx}@example.test']
    pws = {e: 'Pw1' + secrets.token_urlsafe(16) for e in emails}
    for e in emails:
        fo.register(e, pws[e])
    ta, tb = (fo.login(e, pws[e]) for e in emails)

    print('\n=== A: the last seat ===')
    fno, offer = new_flight(admin, 1)
    jobs = [lambda i=i: order_flight(ta if i % 2 == 0 else tb, offer, first=['Ali', 'Veli', 'Ayse', 'Can', 'Ece', 'Nur'][i]) for i in range(6)]
    results = parallel(jobs)
    won = [data(r) for r in results if r[0] == 201]
    for r in won:
        fo.order_ids.append(r['id'])
    check('exactly one order gets the last seat', len(won) == 1, [r[0] for r in results])
    check('the others get 409', all(r[0] == 409 for r in results if r[0] != 201), [(r[0], err(r)) for r in results])

    print('\n=== B + G: double cancel of a paid order ===')
    fno2, offer2 = new_flight(admin, 6)
    s, b = order_flight(ta, offer2)
    o = data((s, b))
    fo.order_ids.append(o['id'])
    s, b = confirm(intent_of(o['id'], ta), ta)
    check('paid', s == 200, (s, err((s, b))))
    paid_total = d(o['totalAmount'])
    res = parallel([lambda: call('POST', f"/api/orders/{o['id']}/cancel", None, ta) for _ in range(5)])
    codes = sorted(r[0] for r in res)
    check('exactly one parallel cancel succeeds', codes.count(200) == 1, codes)
    s, b = call('POST', f"/api/orders/{o['id']}/cancel", None, ta)
    check('a later cancel: 422 ALREADY_CANCELLED', s == 422 and err((s, b)) == 'ALREADY_CANCELLED', (s, err((s, b))))
    t = money_check.totals(admin, o['id'])
    refunded = t[1] if t else None
    check(f'refunded once at most (refunded {refunded}, paid {paid_total})', refunded is not None and refunded <= paid_total, (refunded, paid_total))
    money(admin, o['id'], 'after the double cancel')

    print('\n=== C: pay and cancel at the same moment ===')
    for round_no in range(3):
        s, b = order_flight(tb, offer2, first=['Can', 'Ece', 'Nur'][round_no])
        if s != 201:
            check(f'round {round_no}: order', False, (s, err((s, b))))
            continue
        oc = data((s, b))
        fo.order_ids.append(oc['id'])
        iid = intent_of(oc['id'], tb)
        r_pay, r_cancel = parallel([lambda: confirm(iid, tb), lambda: call('POST', f"/api/orders/{oc['id']}/cancel", None, tb)])
        st = (data(call('GET', f"/api/orders/{oc['id']}", token=tb)) or {}).get('status')
        held = d(psql('payment_db', f"SELECT coalesce(sum(charged_amount),0) FROM escrow_items WHERE order_id='{oc['id']}' AND status='HELD'"))
        print(f'  round {round_no}: pay {r_pay[0]} {err(r_pay)}, cancel {r_cancel[0]} {err(r_cancel)}, status {st}, held {held}')
        check(f'round {round_no}: a cancelled order keeps no held money', st != 'CANCELLED' or held == 0, (st, held))
        check(f'round {round_no}: a confirmed order is paid', st != 'CONFIRMED' or held > 0, (st, held))
        money(admin, oc['id'], f'pay+cancel round {round_no}')

    print('\n=== D: amounts sent by the client ===')
    s, b = order_flight(ta, offer2, first='Nur', extra={'totalAmount': 1, 'amount': 1, 'price': 1, 'unitAmount': 1, 'grossAmount': 1})
    if s == 201:
        od = data((s, b))
        fo.order_ids.append(od['id'])
        check('client amounts ignored: the order costs the server fare', d(od['totalAmount']) >= FARE, od['totalAmount'])
        call('POST', f"/api/orders/{od['id']}/cancel", None, ta)
    else:
        check('client amounts: refused or ignored (no cheap order)', s in (400, 422), (s, err((s, b))))

    print('\n=== E: gateway ===')
    for path in ('/internal/orders/' + str(uuid.uuid4()) + '/invoice', '/internal/users/' + str(uuid.uuid4()) + '/language',
                 '/actuator/env', '/actuator/heapdump', '/actuator/beans', '/actuator/configprops', '/actuator/loggers'):
        s, _ = call('GET', path)
        check(f'{path.split("/")[1]}/{path.split("/")[2]} not reachable from outside', s in (401, 403, 404), s)
    s, _ = call('GET', '/api/orders', headers={'X-User-Id': str(uuid.uuid4()), 'X-User-Role': 'ADMIN'})
    check('X-User headers without a token: 401', s == 401, s)
    s, _ = call('GET', '/api/admin/orders', token=ta, headers={'X-User-Role': 'ADMIN', 'X-User-Id': str(uuid.uuid4())})
    check('customer token + X-User-Role ADMIN: 403', s == 403, s)
    s, _ = call('GET', '/api/admin/orders', token=ta, headers={'x-user-role': 'ADMIN'})
    check('lower-case x-user-role ADMIN: 403', s == 403, s)

    print('\n=== F: loyalty points spent twice in parallel ===')
    cust_b = psql('crm_db', f"SELECT id FROM customers WHERE email='{emails[1]}'")
    s, _ = call('POST', f'/api/customers/{cust_b}/loyalty/adjustments', {'points': 300, 'reason': 'abuse test', 'requestKey': f'ab-{sfx}'}, admin)
    check('300 points given', s == 200, s)
    body = lambda first: {'items': [{'vertical': 'FLIGHT', 'offerId': offer2['offerId'], 'flightPassengers': [
        {'firstName': first, 'lastName': 'Puan', 'type': 'ADULT', **flight_identity(), 'nationality': 'TR'}]}], 'loyaltyPoints': 300}
    res = parallel([lambda: call('POST', '/api/orders/package', body('Ali'), tb), lambda: call('POST', '/api/orders/package', body('Veli'), tb)])
    ok = [data(r) for r in res if r[0] == 201]
    for r in ok:
        fo.order_ids.append(r['id'])
    pts = psql('crm_db', f"SELECT loyalty_points||'|'||held_points FROM customers WHERE id='{cust_b}'")
    print(f'  answers {[(r[0], err(r)) for r in res]}, points|held {pts}')
    check('the 300 points are held for at most one order', len(ok) <= 1 or sum(1 for r in ok if any((i.get('loyaltyPoints') or 0) > 0 for i in r['items'])) <= 1, (len(ok), pts))
    check('points never go below zero', pts and int(pts.split('|')[0]) >= 0, pts)
    for r in ok:
        call('POST', f"/api/orders/{r['id']}/cancel", None, tb)

    failed = [n for n, ok_ in fo.results if not ok_]
    print(f'\n{len(fo.results) - len(failed)}/{len(fo.results)} checks passed')
    if failed:
        print('FAILED: ' + ', '.join(failed))


def cleanup_extra():
    if fo.order_ids:
        ids = ','.join("'" + o + "'" for o in fo.order_ids)
        psql('package_booking_db', f'DELETE FROM order_legal_acceptances WHERE order_id IN ({ids})')
        psql('package_booking_db', f'DELETE FROM order_invoices WHERE order_id IN ({ids})')
        psql('payment_db', f'DELETE FROM payment_reconciliations WHERE order_id IN ({ids})')
        psql('payment_db', f'DELETE FROM payment_checkout_sessions WHERE intent_id IN (SELECT id FROM payment_intents WHERE order_id IN ({ids}))')
        psql('pricing_db', f'DELETE FROM promo_reservations WHERE order_id IN ({ids})')
        psql('crm_db', f'DELETE FROM loyalty_transactions WHERE order_id IN ({ids})')
    if fo.created_emails:
        q = ','.join("'" + e + "'" for e in fo.created_emails)
        psql('crm_db', f'DELETE FROM loyalty_transactions WHERE customer_id IN (SELECT id FROM customers WHERE email IN ({q}))')
        psql('notification_db', f'DELETE FROM notifications WHERE recipient IN ({q})')


if __name__ == '__main__':
    try:
        main()
    finally:
        cleanup_extra()
        fo.cleanup()
        r = subprocess.run([sys.executable, '/home/basar/Desktop/projects/waylo/notes/tools/persona/helpers/denge.py'], capture_output=True, text=True)
        print('denge:', (r.stdout or r.stderr).strip()[-300:])
    failed = [n for n, ok in fo.results if not ok]
    sys.exit(1 if failed else 0)
