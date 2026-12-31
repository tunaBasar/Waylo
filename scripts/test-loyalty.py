#!/usr/bin/env python3
"""Live acceptance of the loyalty ledger (LOYALTY-CONTRACT.md, crm V8 loyalty_transactions).

Earning is on in the default stack (CRM_LOYALTY_POINTS_PER_TRY defaults to 1). The tier checks at the end additionally need
the tier override:
  docker compose -f docker-compose.yml -f scripts/docker-compose.loyalty.yml up -d --no-deps --no-build crm-service
and restored afterwards with: docker compose up -d --no-deps --no-build crm-service
Without it the tier part is skipped (printed), every other check runs.

Covers every ledger type and rule:
  ADJUST   admin +/- with required reason, idempotent per requestKey, minus below 0 rejected
  quote    maxPoints = min(balance, half the total) rounded down to 100-point steps, 0 for non-TRY
  HOLD     order with points: step (100s), cap (half), insufficient, then 100 points = 1,00 TL PLATFORM discount
  COMMIT   capture spends the hold (held -> 0, balance unchanged)
  RELEASE  unpaid cancel gives the held points back, twice = once
  RETURN   paid cancel gives back floor(points x refund / paid), never more than committed, replay = once
  EARN     a car scan earns nothing, the return record earns floor(paid TRY); duplicate ORDER_ITEM_REDEEMED adds nothing; non-TRY ignored
  REVERSAL internal reversal of an earned item takes the points back once (at most to 0)
  overspend: 8 parallel holds each worth the whole balance on different orders, exactly one wins, held never negative
After every step: customers.loyalty_points == sum(loyalty_transactions.points) and held_points == open holds.
Fixture data is removed at the end.
"""
import concurrent.futures
import datetime
import importlib.util
import json
import pathlib
import secrets
import subprocess
import sys
import time
import uuid

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import service_token  # noqa: E402  signed X-Service-Token for direct /internal calls

spec = importlib.util.spec_from_file_location('car_order', HERE / 'test-car-order.py')
car = importlib.util.module_from_spec(spec)
spec.loader.exec_module(car)
call, check, data, err, psql = car.call, car.check, car.data, car.err, car.psql
CRM = 'http://localhost:18088'


def internal(method, path, body=None):
    return call(method, path, body, base=CRM, headers=service_token.headers('package-booking-service', 'crm-service'))


def publish(cust_id, item_id, amount, currency='TRY', order_id=None):
    ev = {'eventId': str(uuid.uuid4()), 'eventType': 'ORDER_ITEM_REDEEMED', 'source': 'loyalty-test',
          'orderId': order_id or str(uuid.uuid4()), 'orderItemId': item_id, 'customerId': cust_id, 'currency': currency,
          'amount': amount}
    line = '__TypeId__:orderItemRedeemed\t' + json.dumps(ev)
    subprocess.run(['docker', 'exec', '-i', 'waylo-kafka', 'kafka-console-producer', '--bootstrap-server', 'kafka:29092',
                    '--topic', 'order-events', '--property', 'parse.headers=true'],
                   input=line + '\n', text=True, capture_output=True)


def state(cust_id):
    """(spendable, held, ledger sum, open holds, tier) straight from crm_db."""
    r = psql('crm_db', f"""SELECT c.loyalty_points||'|'||c.held_points||'|'||
        (SELECT coalesce(sum(points),0) FROM loyalty_transactions WHERE customer_id=c.id)||'|'||
        (SELECT coalesce(-sum(h.points),0) FROM loyalty_transactions h WHERE h.customer_id=c.id AND h.type='HOLD'
           AND NOT EXISTS (SELECT 1 FROM loyalty_transactions x WHERE x.order_id=h.order_id AND x.type IN ('COMMIT','RELEASE')))||'|'||c.tier
        FROM customers c WHERE c.id='{cust_id}'""")
    if not r:
        return -1, -1, -2, -2, '?'
    p, h, s, o, t = r.split('|')
    return int(p), int(h), int(s), int(o), t


def invariant(cust_id, step):
    p, h, s, o, _ = state(cust_id)
    check(f'[{step}] balance {p} = ledger sum {s}, held {h} = open holds {o}', p == s and h == o and p >= 0 and h >= 0, (p, h, s, o))
    return p, h


def wait_points(cust_id, expected, secs=30):
    for _ in range(secs):
        if state(cust_id)[0] == expected:
            return True
        time.sleep(1)
    return False


def types_of(token, order_id):
    return [e['type'] for e in data(call('GET', f'/api/customers/me/loyalty/orders/{order_id}', token=token)[1]) or []]


def main():
    admin_email, admin_pw = car.env_value('WAYLO_BOOTSTRAP_ADMIN_EMAIL'), car.env_value('WAYLO_BOOTSTRAP_ADMIN_PASSWORD')
    ce, pe = f'loy-c-{uuid.uuid4().hex[:10]}@example.test', f'loy-p-{uuid.uuid4().hex[:10]}@example.test'
    pc, pp = 'Cust1' + secrets.token_urlsafe(16), 'Part1' + secrets.token_urlsafe(16)
    for e, pw in [(ce, pc), (pe, pp)]:
        car.register(e, pw)
        psql('auth_db', f"UPDATE users SET email_verified = true WHERE email = '{e}'")
        time.sleep(13)
    cust, partner, admin = car.login(ce, pc), car.login(pe, pp), car.login(admin_email, admin_pw)
    car.ensure_driver_licence(cust, admin)
    cust_id = psql('auth_db', f"SELECT id FROM users WHERE email='{ce}'")
    for _ in range(20):
        if psql('crm_db', f"SELECT count(*) FROM customers WHERE id='{cust_id}'") == '1':
            break
        time.sleep(1)

    print('\n=== empty account ===')
    me = data(call('GET', '/api/customers/me/loyalty', token=cust)[1]) or {}
    check('/me/loyalty: earning on, 0 points, 0 held', me.get('earningEnabled') is True and me.get('points') == 0
          and me.get('heldPoints') == 0, me)
    invariant(cust_id, 'start')

    print('\n=== ADJUST ===')
    adj = f'/api/customers/{cust_id}/loyalty/adjustments'
    s, r, _ = call('POST', adj, {'points': 5000}, admin)
    check('adjustment without reason 400 LOYALTY_REASON_REQUIRED', s == 400 and err(r) == 'LOYALTY_REASON_REQUIRED', (s, err(r)))
    s, r, _ = call('POST', adj, {'points': 5000, 'reason': 'canlı test'}, cust)
    check('customer cannot adjust (403)', s == 403, s)
    key = f'lt-{uuid.uuid4().hex[:8]}'
    s1, _, _ = call('POST', adj, {'points': 5000, 'reason': 'canlı test', 'requestKey': key}, admin)
    s2, _, _ = call('POST', adj, {'points': 5000, 'reason': 'canlı test', 'requestKey': key}, admin)
    check('+5000 twice with one requestKey booked once', s1 == 200 and s2 == 200 and state(cust_id)[0] == 5000, state(cust_id))
    s, r, _ = call('POST', adj, {'points': -6000, 'reason': 'fazla düşüm'}, admin)
    check('minus below 0 rejected LOYALTY_INSUFFICIENT', s == 422 and err(r) == 'LOYALTY_INSUFFICIENT', (s, err(r)))
    s, _, _ = call('POST', adj, {'points': -1000, 'reason': 'düzeltme', 'requestKey': key + '-m'}, admin)
    call('POST', adj, {'points': 1000, 'reason': 'geri', 'requestKey': key + '-p'}, admin)
    check('-1000 then +1000 adjustments', s == 200 and state(cust_id)[0] == 5000, state(cust_id))
    invariant(cust_id, 'adjust')

    print('\n=== quote (cap and steps) ===')
    q = lambda total, cur='TRY': data(call('GET', f'/api/customers/me/loyalty/quote?total={total}&currency={cur}', token=cust)[1]) or {}
    check('quote 30 TL: half = 15 TL = 1500 points', q('30.00').get('maxPoints') == 1500, q('30.00'))
    check('quote 12,99 TL: half 6,49 TL -> 600 points (100 steps, down)', q('12.99').get('maxPoints') == 600, q('12.99'))
    check('quote 3000 TL: limited by the 5000 balance', q('3000').get('maxPoints') == 5000
          and float(q('3000').get('maxDiscount', 0)) == 50, q('3000'))
    check('quote EUR: 0', q('3000', 'EUR').get('maxPoints') == 0, q('3000', 'EUR'))

    print('\n=== HOLD / COMMIT ===')
    org_id, branch, _v, _p, _r, pickup_at, return_at = car._setup_org(admin, partner, pe)

    def car_item(days=0):
        import datetime
        f = '%Y-%m-%dT%H:%M:%S'
        pa = datetime.datetime.strptime(pickup_at[:19], f) + datetime.timedelta(days=days)
        ra = datetime.datetime.strptime(return_at[:19], f) + datetime.timedelta(days=days)
        return {'vertical': 'CAR', 'pickupBranchId': branch, 'returnBranchId': branch, 'category': 'ECONOMY',
                'transmission': 'MANUAL', 'pickupAt': pa.strftime(f), 'returnAt': ra.strftime(f), 'driverAge': 30}

    def order(points, days=0):
        s, r, _ = call('POST', '/api/orders/package', {'items': [car_item(days)], 'loyaltyPoints': points}, cust)
        o = data(r) or {}
        if o.get('id'):
            car.order_ids.append(o['id'])
        return s, r, o

    def pay(oid):
        s, r, _ = call('POST', f'/api/payments/orders/{oid}/intent', None, cust)
        s, r, _ = call('POST', f"/api/payments/intents/{(data(r) or {}).get('id')}/confirm", {'paymentToken': 'TEST_OK'}, cust)
        return s

    s, r, _ = order(150)
    check('150 points: LOYALTY_STEP', s == 422 and err(r) == 'LOYALTY_STEP', (s, err(r)))
    s, r, _ = order(6000)
    check('more than the balance: LOYALTY_INSUFFICIENT (or CAP)', s == 422 and err(r) in ('LOYALTY_INSUFFICIENT', 'LOYALTY_CAP'), (s, err(r)))
    p, h = invariant(cust_id, 'rejected orders')
    check('rejected orders hold nothing', (p, h) == (5000, 0), (p, h))
    s, r, o1 = order(1000)
    check('order with 1000 points 201', s == 201, (s, err(r)))
    it = (o1.get('items') or [{}])[0]
    check('item: 1000 points = 10,00 TL PLATFORM discount', it.get('loyaltyPoints') == 1000 and it.get('discountFundedBy') == 'PLATFORM'
          and float(it.get('discountAmount') or 0) >= 10, it)
    p, h = invariant(cust_id, 'hold')
    check('HOLD: 4000 spendable, 1000 held', (p, h) == (4000, 1000), (p, h))
    check('order entries: HOLD', types_of(cust, o1.get('id')) == ['HOLD'], types_of(cust, o1.get('id')))
    hs = internal('POST', '/internal/loyalty/holds', {'customerId': cust_id, 'orderId': o1.get('id'), 'points': 1000,
                                                     'orderTotal': o1.get('totalAmount'), 'currency': 'TRY'})
    check('replayed hold for the same order: same entry, nothing more held', hs[0] == 200 and state(cust_id)[:2] == (4000, 1000), (hs[0], state(cust_id)))
    hs = internal('POST', '/internal/loyalty/holds', {'customerId': cust_id, 'orderId': o1.get('id'), 'points': 2000,
                                                     'orderTotal': o1.get('totalAmount'), 'currency': 'TRY'})
    check('hold replay with other points: LOYALTY_HOLD_CONFLICT', hs[0] == 422 and err(hs[1]) == 'LOYALTY_HOLD_CONFLICT', hs[:2])
    check('pay order 1', pay(o1['id']) == 200)
    p, h = invariant(cust_id, 'commit')
    check('COMMIT: 4000 spendable, 0 held', (p, h) == (4000, 0), (p, h))
    internal('POST', f"/internal/loyalty/orders/{o1['id']}/commit")
    check('commit replay adds nothing', types_of(cust, o1['id']).count('COMMIT') == 1 and state(cust_id)[:2] == (4000, 0), types_of(cust, o1['id']))
    rl = internal('POST', f"/internal/loyalty/orders/{o1['id']}/release")
    check('release after commit gives nothing back', state(cust_id)[:2] == (4000, 0) and 'RELEASE' not in types_of(cust, o1['id']), rl[:2])

    print('\n=== RELEASE ===')
    s, r, o2 = order(500, days=10)
    check('unpaid order with 500 points', s == 201 and state(cust_id)[:2] == (3500, 500), (s, err(r), state(cust_id)))
    call('POST', f"/api/orders/{o2.get('id')}/cancel", None, cust)
    internal('POST', f"/internal/loyalty/orders/{o2.get('id')}/release")
    p, h = invariant(cust_id, 'release')
    check('RELEASE once: 4000 spendable, 0 held', (p, h) == (4000, 0) and types_of(cust, o2.get('id')) == ['HOLD', 'RELEASE'],
          (p, h, types_of(cust, o2.get('id'))))
    cm = internal('POST', f"/internal/loyalty/orders/{o2.get('id')}/commit")
    check('commit after release: LOYALTY_HOLD_RELEASED', cm[0] == 422 and err(cm[1]) == 'LOYALTY_HOLD_RELEASED', cm[:2])

    print('\n=== RETURN ===')
    s, r, o3 = order(1000, days=20)
    check('order 3 with 1000 points paid', s == 201 and pay(o3['id']) == 200, (s, err(r)))
    before = state(cust_id)[0]
    call('POST', f"/api/orders/{o3['id']}/cancel", None, cust)
    i3 = (o3.get('items') or [{}])[0]
    refund = float(psql('package_booking_db', f"SELECT coalesce(refund_amount,0) FROM order_items WHERE id='{i3.get('id')}'") or 0)
    paid = float(psql('package_booking_db', f"SELECT coalesce(net_amount, unit_amount*quantity) FROM order_items WHERE id='{i3.get('id')}'") or 1)
    expected = 1000 if refund >= paid else int(1000 * refund // paid)
    p, h = invariant(cust_id, 'return')
    check(f'RETURN floor(1000 x {refund} / {paid}) = {expected}', p == before + expected, (before, p, refund, paid))
    rr = internal('POST', f"/internal/loyalty/orders/{o3['id']}/returns", {'orderItemId': i3.get('id'), 'itemPoints': 1000,
                                                                          'refundAmount': paid, 'paidAmount': paid, 'key': i3.get('id')})
    check('return replay with the same key adds nothing', state(cust_id)[0] == p, (rr[0], state(cust_id)))
    rr = internal('POST', f"/internal/loyalty/orders/{o3['id']}/returns", {'orderItemId': i3.get('id'), 'itemPoints': 1000,
                                                                          'refundAmount': paid, 'paidAmount': paid, 'key': 'extra-' + str(uuid.uuid4())})
    check('a second return never exceeds the committed 1000', state(cust_id)[0] <= before + 1000, (rr[0], state(cust_id)))
    invariant(cust_id, 'return replay')

    print('\n=== EARN (voucher redeem) ===')
    base = state(cust_id)[0]
    v = (data(call('GET', f"/api/orders/{o1['id']}/vouchers", token=cust)[1]) or [None])[0]
    psql('package_booking_db', f"UPDATE vouchers SET valid_from = now() - interval '1 hour' WHERE id='{v['voucherId']}'")
    s, r, _ = call('POST', f'/api/partner/organizations/{org_id}/vouchers/redeem', {'payload': v['payload']}, partner)
    i1 = (o1.get('items') or [{}])[0]
    net = float(psql('package_booking_db', f"SELECT coalesce(net_amount, unit_amount*quantity) FROM order_items WHERE id='{i1.get('id')}'") or 0)
    # DECISIONS-3112 1.1/1.3: a car scan marks the pickup only, the points come with the return record
    time.sleep(4)
    check('car scan earns no points yet', s == 200 and state(cust_id)[0] == base, (s, base, state(cust_id)))
    rental = psql('package_booking_db', f"SELECT fulfillment_ref FROM order_items WHERE id='{i1.get('id')}'")
    rs, rr, _ = call('POST', f'/api/partner/organizations/{org_id}/rentals/{rental}/return',
                     {'returnedAt': datetime.datetime.now(datetime.timezone.utc).isoformat(), 'condition': 'NO_DAMAGE',
                      'charges': [], 'photoIds': []}, partner)
    check('return record saved', rs == 201, (rs, err(rr)))
    check(f'return earns floor(paid {net}) points', rs == 201 and wait_points(cust_id, base + int(net)), (rs, base, state(cust_id)))
    earned = state(cust_id)[0]
    publish(cust_id, i1['id'], net, order_id=o1['id'])
    publish(cust_id, i1['id'], net, order_id=o1['id'])
    publish(cust_id, str(uuid.uuid4()), 500.0, 'EUR')
    time.sleep(6)
    check('duplicate redeem events and a EUR event add nothing', state(cust_id)[0] == earned, state(cust_id))
    check('order 1 entries: HOLD, COMMIT, EARN', types_of(cust, o1['id']) == ['HOLD', 'COMMIT', 'EARN'], types_of(cust, o1['id']))
    invariant(cust_id, 'earn')

    print('\n=== REVERSAL ===')
    rv = internal('POST', f"/internal/loyalty/items/{i1['id']}/reversal")
    rv2 = internal('POST', f"/internal/loyalty/items/{i1['id']}/reversal")
    p, _ = invariant(cust_id, 'reversal')
    check(f'REVERSAL takes the {int(net)} earned points back once', rv[0] == 200 and rv2[0] == 200 and p == earned - int(net), (rv[0], p))
    nr = internal('POST', f'/internal/loyalty/items/{uuid.uuid4()}/reversal')
    check('reversal of an item that earned nothing changes nothing', state(cust_id)[0] == p, (nr[0], state(cust_id)))

    print('\n=== parallel overspend ===')
    bal = state(cust_id)[0]
    want = bal - bal % 100
    oids = [str(uuid.uuid4()) for _ in range(8)]

    def try_hold(oid):
        return internal('POST', '/internal/loyalty/holds', {'customerId': cust_id, 'orderId': oid, 'points': want,
                                                           'orderTotal': want * 2, 'currency': 'TRY'})[0]

    with concurrent.futures.ThreadPoolExecutor(8) as ex:
        codes = list(ex.map(try_hold, oids))
    p, h = invariant(cust_id, 'parallel holds')
    check(f'8 parallel holds of {want}: exactly one wins, the rest LOYALTY_INSUFFICIENT', codes.count(200) == 1
          and codes.count(422) == 7 and p == bal - want and h == want, (codes, p, h))
    for oid in oids:
        internal('POST', f'/internal/loyalty/orders/{oid}/release')
    p, h = invariant(cust_id, 'parallel release')
    check('releasing all gives the balance back', (p, h) == (bal, 0), (p, h))

    me = data(call('GET', '/api/customers/me/loyalty', token=cust)[1]) or {}
    check('/me/loyalty matches crm_db and lists the history', me.get('points') == p and me.get('heldPoints') == 0
          and len(me.get('history') or []) > 0, (me.get('points'), me.get('heldPoints')))
    s, _, _ = call('GET', f'/api/customers/{cust_id}/loyalty', token=cust)
    check('customer cannot read the admin view (403)', s == 403, s)

    print('\n=== tiers (needs scripts/docker-compose.loyalty.yml) ===')
    if psql('crm_db', f"SELECT tier FROM customers WHERE id='{cust_id}'") is not None and \
            data(call('GET', '/api/customers/me', token=cust)[1]).get('tier') is not None:
        publish(cust_id, str(uuid.uuid4()), float(max(3300 - p, 1)))
        time.sleep(6)
        tier = state(cust_id)[4]
        if tier == 'BRONZE' or tier in ('', '?', 'NONE'):
            print('  tier thresholds not set (override not active), skipped')
        else:
            check('GOLD at >= 3300 points', tier == 'GOLD', state(cust_id))
        invariant(cust_id, 'tiers')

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
