#!/usr/bin/env python3
"""Live acceptance test for POST /api/orders/package (PACKAGE-ORDER-CONTRACT.md).

Hotel + car in one order -> one payment intent -> two escrow items and two vouchers with their own windows ->
partner redeem of the car keeps both escrows held, the return record of the car releases only the car escrow
(DECISIONS-3112 1.1). Failure path: the car slot is taken, so the second item of a
new package fails, the hotel hold taken first is released and no order exists. Cancel preview lists both items.
Admin orders list shows the order, a customer gets 403. Flight is covered by test-flight-order.py (needs a configured
seller), it is not part of this fixture.

Reuses the car fixture and helpers of test-car-order.py. Credentials never printed, fixture data removed at the end.
"""
import datetime
import importlib.util
import pathlib
import secrets
import sys
import time
import uuid

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import hotel_documents  # noqa: E402
import hotel_helper  # noqa: E402

HERE = pathlib.Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('car_order', HERE / 'test-car-order.py')
car = importlib.util.module_from_spec(spec)
spec.loader.exec_module(car)
call, check, data, err, psql = car.call, car.check, car.data, car.err, car.psql

hotel_state = {'hotel': None, 'org': None}


def hotel_cleanup():
    hid, oid = hotel_state['hotel'], hotel_state['org']
    if oid:
        psql('payment_db', f"DELETE FROM commission_rates WHERE supplier_organization_id='{oid}'")
    if oid:
        psql('hotel_db', f"DELETE FROM hotel_documents WHERE organization_id='{oid}'")
    if hid:
        for t in ('hotel_publication_request_media', 'hotel_media_decisions', 'hotel_media',
                  'hotel_publication_decisions', 'hotel_publication_requests', 'hotel_holds', 'hotel_quotes', 'inventory_adjustments', 'daily_rates', 'daily_inventory',
                  'rate_plans', 'room_types'):
            psql('hotel_db', f"DELETE FROM {t} WHERE hotel_id='{hid}'")
        psql('hotel_db', f"DELETE FROM hotels WHERE id='{hid}'")
    if oid:
        psql('auth_db', f"DELETE FROM role_assignments WHERE organization_id='{oid}'")
        psql('auth_db', f"DELETE FROM organization_memberships WHERE organization_id='{oid}'")
        psql('auth_db', f"DELETE FROM organizations WHERE id='{oid}'")


def publish_hotel(hotel_id, owner_token, admin_token):
    # Publication workflow: documents approved first, then the owner submits, admin approves and publishes
    hotel_documents.ensure_hotel_documents('http://localhost:8080', hotel_documents.bearer(owner_token),
                                           hotel_documents.bearer(admin_token), hotel_state['org'], hotel_id)
    # D137: a request needs a description (set at creation) and 3 photos
    hotel_helper.add_publication_photos('http://localhost:8080', hotel_documents.bearer(owner_token), hotel_id)
    s, body, _ = call('POST', f'/api/hotels/{hotel_id}/publication-requests', {}, owner_token)
    check('hotel publication request submitted', s in (200, 201), s)
    rid = ((body or {}).get('data') or {}).get('id')
    s, _, _ = call('POST', f'/api/admin/hotel-publications/{rid}/decisions',
                   {'decision': 'APPROVE_AND_PUBLISH', 'expectedVersion': 0}, admin_token)
    check('hotel approved and published', s == 200, s)


def hotel_fixture(admin, partner):
    org = data(call('POST', '/api/organizations', {'name': f'pkg-hotel-{uuid.uuid4().hex[:6]}',
                                                    'businessType': 'HOTEL', 'legalType': 'COMPANY'}, partner))['id']
    hotel_state['org'] = org
    hotel = data(call('POST', '/api/hotels', {'name': 'Package test hotel', 'city': f'PK{uuid.uuid4().hex[:6]}',
                                              'country': 'TR', 'address': 'Test only', 'starRating': 3,
                                              'organizationId': org, 'description': hotel_helper.PUBLICATION_DESCRIPTION}, partner))['id']
    hotel_state['hotel'] = hotel
    call('POST', f'/api/admin/organizations/{org}/approve', token=admin)
    room = data(call('POST', f'/api/hotels/{hotel}/room-types', {'code': 'PK_DBL', 'name': 'PK double', 'maxAdults': 2,
                                                                 'maxChildren': 0, 'maxOccupancy': 2}, partner))
    plan = data(call('POST', f'/api/hotels/{hotel}/rate-plans', {'code': 'PK_FLEX', 'name': 'PK flex', 'mealPlan': 'BREAKFAST',
                                                                 'cancellationPolicy': 'FREE_CANCELLATION',
                                                                 'freeCancellationDaysBefore': 2}, partner))
    start = datetime.date.today() + datetime.timedelta(days=45)
    nights = [(start + datetime.timedelta(days=i)).isoformat() for i in range(2)]
    call('PUT', f'/api/hotels/{hotel}/inventory', {'items': [
        {'roomTypeId': room['id'], 'stayDate': n, 'allotment': 5, 'expectedVersion': None} for n in nights],
        'reason': 'package acceptance fixture'}, partner)
    call('PUT', f'/api/hotels/{hotel}/rates', {'items': [
        {'roomTypeId': room['id'], 'ratePlanId': plan['id'], 'stayDate': n, 'occupancy': 2, 'currency': 'TRY', 'amount': a}
        for n, a in zip(nights, [1000.00, 1500.00])]}, partner)
    publish_hotel(hotel, partner, admin)
    s, _, _ = call('POST', '/api/admin/commission-rates', {'vertical': 'HOTEL', 'supplierOrganizationId': org, 'rate': 0.125},
                   admin)
    check('hotel commission rate created', s in (200, 201), s)
    return hotel, room, plan, nights, (start + datetime.timedelta(days=2)).isoformat()


def main():
    admin_email = car.env_value('WAYLO_BOOTSTRAP_ADMIN_EMAIL')
    admin_pw = car.env_value('WAYLO_BOOTSTRAP_ADMIN_PASSWORD')
    cust_email = f'pkg-cust-{uuid.uuid4().hex[:10]}@example.test'
    part_email = f'pkg-part-{uuid.uuid4().hex[:10]}@example.test'
    pw_c, pw_p = 'Cust1' + secrets.token_urlsafe(16), 'Part1' + secrets.token_urlsafe(16)
    for e, pw in [(cust_email, pw_c), (part_email, pw_p)]:
        car.register(e, pw)
        psql('auth_db', f"UPDATE users SET email_verified = true WHERE email = '{e}'")
        time.sleep(13)
    cust, partner, admin = car.login(cust_email, pw_c), car.login(part_email, pw_p), car.login(admin_email, admin_pw)
    car.ensure_driver_licence(cust, admin)
    cust_id = psql('auth_db', f"SELECT id FROM users WHERE email='{cust_email}'")

    print('\n=== setup: car org + hotel org ===')
    org_id, branch, _veh, pick_dt, ret_dt, pickup_at, return_at = car._setup_org(admin, partner, part_email)
    hotel, room, plan, nights, check_out = hotel_fixture(admin, partner)

    def quote():
        return data(call('POST', '/api/quotes', {'hotelId': hotel, 'roomTypeId': room['id'], 'ratePlanId': plan['id'],
                                                  'checkIn': nights[0], 'checkOut': check_out, 'rooms': 1, 'adults': 2,
                                                  'childrenAges': []}, cust))

    car_item = {'vertical': 'CAR', 'pickupBranchId': branch, 'returnBranchId': branch, 'category': 'ECONOMY',
                'transmission': 'MANUAL', 'pickupAt': pickup_at, 'returnAt': return_at, 'driverAge': 30}

    print('\n=== package create ===')
    q1 = quote()
    body = {'items': [{'vertical': 'HOTEL', 'quoteId': q1['quoteId']}, car_item]}
    s, r, _ = call('POST', '/api/orders/package', body, cust)
    check('package create 201', s == 201, (s, err(r)))
    order = data(r)
    oid = order['id']
    car.order_ids.append(oid)
    items = order['items']
    check('one order with 2 items HOTEL+CAR', [i['vertical'] for i in items] == ['HOTEL', 'CAR'], items)
    check('total == sum of items', abs(float(order['totalAmount']) - sum(float(i['unitAmount']) for i in items)) < 0.005,
          order['totalAmount'])
    check('order PENDING with holdExpiresAt', order['status'] == 'PENDING' and bool(order.get('holdExpiresAt')), order['status'])
    holds = psql('hotel_db', f"SELECT status FROM hotel_holds WHERE order_correlation_id='{oid}'")
    check('hotel hold HELD', holds == 'HELD', holds)
    s, r, _ = call('POST', '/api/orders/package', body, car.login(admin_email, admin_pw))
    check('admin package order 403 ADMIN_CANNOT_PURCHASE', s == 403 and err(r) == 'ADMIN_CANNOT_PURCHASE', (s, err(r)))

    print('\n=== cancel preview per item ===')
    s, r, _ = call('GET', f'/api/orders/{oid}/cancellation-preview', token=cust)
    pv = data(r)
    check('preview lists both items', s == 200 and len(pv['items']) == 2, (s, pv))

    print('\n=== one payment ===')
    s, r, _ = call('POST', f'/api/payments/orders/{oid}/intent', None, cust)
    intent = data(r)
    check('one intent for the order total', s in (200, 201) and float(intent['amount']) == float(order['totalAmount']), (s, intent))
    s, r, _ = call('POST', f'/api/payments/intents/{intent["id"]}/confirm', {'paymentToken': 'TEST_OK'}, cust)
    check('payment AUTHORIZED', s == 200 and data(r)['status'] == 'AUTHORIZED', (s, err(r)))
    check('order CONFIRMED', data(call('GET', f'/api/orders/{oid}', token=cust)[1])['status'] == 'CONFIRMED')
    esc = psql('payment_db', f"SELECT string_agg(vertical||':'||status, ',' ORDER BY vertical) FROM escrow_items WHERE order_id='{oid}'")
    check('two escrow items HELD (CAR, HOTEL)', esc == 'CAR:HELD,HOTEL:HELD', esc)
    check('one payment intent row', psql('payment_db', f"SELECT count(*) FROM payment_intents WHERE order_id='{oid}'") == '1')
    check('hotel hold CONFIRMED', psql('hotel_db', f"SELECT status FROM hotel_holds WHERE order_correlation_id='{oid}'") == 'CONFIRMED')

    print('\n=== vouchers ===')
    s, r, _ = call('GET', f'/api/orders/{oid}/vouchers', token=cust)
    vs = data(r) or []
    check('2 vouchers, own windows', len(vs) == 2 and len({(v['validFrom'], v['validUntil']) for v in vs}) == 2, vs)
    car_item_id = next(i['id'] for i in items if i['vertical'] == 'CAR')
    car_voucher = next(v for v in vs if v['orderItemId'] == car_item_id)

    print('\n=== redeem car keeps the money held, the return releases only the car escrow ===')
    psql('package_booking_db', f"UPDATE vouchers SET valid_from = now() - interval '1 hour' WHERE id='{car_voucher['voucherId']}'")
    # D140 short code: the customer's code, typed in lower case with a dash; another company's code is INVALID there
    hotel_short = next(v for v in vs if v['orderItemId'] != car_item_id).get('shortCode') or ''
    car_short = car_voucher.get('shortCode') or ''
    check('D140 customer vouchers carry an 8-sign short code', len(car_short) == 8 and len(hotel_short) == 8, (car_short, hotel_short))
    RC = f'/api/partner/organizations/{org_id}/vouchers/redeem'
    s, r, _ = call('POST', RC, {'payload': hotel_short}, partner)
    check("D140 the hotel's short code at the car company is INVALID (no oracle)", s == 422 and err(r) == 'INVALID_VOUCHER', (s, err(r)))
    typed = (car_short[:4] + '-' + car_short[4:]).lower()
    s, r, _ = call('POST', RC, {'payload': typed}, partner)
    check('D140 car redeem by short code 200 (lower case, dash)', s == 200, (s, err(r)))
    s, r, _ = call('POST', RC, {'payload': car_short}, partner)
    check('D140 the same short code again: ALREADY_REDEEMED', s == 409 and err(r) == 'ALREADY_REDEEMED', (s, err(r)))
    # 10 short-code tries per organization and minute: the 11th answers 429 (3 used above; a new minute may start in between)
    answers = []
    for _ in range(12):
        s, r, _ = call('POST', RC, {'payload': 'ZZZZ-ZZZZ'}, partner)
        answers.append(s)
        if s == 429:
            break
    first = answers.index(429) + 4 if 429 in answers else None
    check('D140 the short-code limit pauses with 429 TOO_MANY_ATTEMPTS, all before it INVALID', first is not None
          and all(a in (404, 409, 422) for a in answers[:-1]) and err(r) == 'TOO_MANY_ATTEMPTS', (first, answers, err(r)))
    print(f'  first 429 at short-code try {first} of this minute (11 unless the minute turned)')
    esc_sql = f"SELECT string_agg(vertical||':'||status, ',' ORDER BY vertical) FROM escrow_items WHERE order_id='{oid}'"
    check('car scan keeps CAR and HOTEL held', psql('payment_db', esc_sql) == 'CAR:HELD,HOTEL:HELD', psql('payment_db', esc_sql))
    rental = psql('package_booking_db', f"SELECT fulfillment_ref FROM order_items WHERE id='{car_item_id}'")
    s, r, _ = call('POST', f'/api/partner/organizations/{org_id}/rentals/{rental}/return',
                   {'returnedAt': datetime.datetime.now(datetime.timezone.utc).isoformat(), 'condition': 'NO_DAMAGE',
                    'charges': [], 'photoIds': []}, partner)
    check('car return record saved', s == 201, (s, err(r)))
    esc = ''
    for _ in range(30):
        esc = psql('payment_db', esc_sql)
        if esc == 'CAR:RELEASED,HOTEL:HELD':
            break
        time.sleep(2)
    check('only CAR released, HOTEL still HELD', esc == 'CAR:RELEASED,HOTEL:HELD', esc)

    print('\n=== abuse check 01.01.2027: a scanned hotel item cannot be cancelled by the customer ===')
    hotel_item_id = next(i['id'] for i in items if i['vertical'] == 'HOTEL')
    hotel_voucher = next(v for v in vs if v['orderItemId'] == hotel_item_id)
    psql('package_booking_db', f"UPDATE vouchers SET valid_from = now() - interval '1 hour' WHERE id='{hotel_voucher['voucherId']}'")
    s, r, _ = call('POST', f"/api/partner/organizations/{hotel_state['org']}/vouchers/redeem", {'payload': hotel_voucher['shortCode']}, partner)
    check('hotel scanned by its short code (check-in), the car limit does not count here', s == 200, (s, err(r)))
    s, r, _ = call('POST', f'/api/orders/{oid}/cancel', None, cust)
    # the car was picked up too, its guard may answer first
    check('customer cancel of the order after the scan refused 422', s == 422 and err(r) in ('ESCROW_ALREADY_RELEASED', 'RENTAL_PICKED_UP'), (s, err(r)))
    s, r, _ = call('POST', f'/api/orders/{oid}/items/{hotel_item_id}/cancel', {}, cust)
    check('customer cancel of the scanned hotel item refused', s in (409, 422), (s, err(r)))
    check('order still CONFIRMED, no refund', data(call('GET', f'/api/orders/{oid}', token=cust)[1])['status'] == 'CONFIRMED'
          and psql('payment_db', f"SELECT count(*) FROM escrow_items WHERE order_id='{oid}' AND status='REFUNDED'") == '0')

    print('\n=== failure path: second item unavailable ===')
    before = psql('package_booking_db', f"SELECT count(*) FROM orders WHERE customer_id='{cust_id}'")
    q2 = quote()
    s, r, _ = call('POST', '/api/orders/package', {'items': [{'vertical': 'HOTEL', 'quoteId': q2['quoteId']}, car_item]}, cust)
    check('409 NO_VEHICLE_AVAILABLE with itemIndex 1', s == 409 and err(r) == 'NO_VEHICLE_AVAILABLE' and r.get('itemIndex') == 1, (s, r))
    check('no order created', psql('package_booking_db', f"SELECT count(*) FROM orders WHERE customer_id='{cust_id}'") == before)
    st = psql('hotel_db', f"SELECT string_agg(status, ',') FROM hotel_holds WHERE quote_id='{q2['quoteId']}'")
    check('first hold released (compensation)', st == 'RELEASED', st)

    print('\n=== loyalty points (LOYALTY-CONTRACT.md 3, 4) ===')
    # earning is on: earlier steps of this script may already have earned points, so all checks are deltas from here.
    # The car redeem above earns asynchronously (ORDER_ITEM_REDEEMED -> crm): wait for its EARN before reading base0.
    for _ in range(20):
        earned = [e for e in data(call('GET', f'/api/customers/me/loyalty/orders/{oid}', token=cust)[1]) or []
                  if e.get('type') == 'EARN' and e.get('orderItemId') == car_item_id]
        if earned:
            break
        time.sleep(1)
    check('car redeem earned its points before the loyalty section', bool(earned), earned)
    base0 = (data(call('GET', '/api/customers/me/loyalty', token=cust)[1]) or {}).get('points', 0)
    s, r, _ = call('POST', f'/api/customers/{cust_id}/loyalty/adjustments', {'points': 5000}, admin)
    check('adjustment without reason 400', s == 400, (s, err(r)))
    s, r, _ = call('POST', f'/api/customers/{cust_id}/loyalty/adjustments',
                   {'points': 5000, 'reason': 'live test', 'requestKey': f'lt-{cust_id}'}, admin)
    check('admin adjustment +5000 with reason', s == 200, (s, err(r)))
    s, r, _ = call('POST', f'/api/customers/{cust_id}/loyalty/adjustments',
                   {'points': 5000, 'reason': 'live test', 'requestKey': f'lt-{cust_id}'}, admin)
    me = data(call('GET', '/api/customers/me/loyalty', token=cust)[1]) or {}
    check('same requestKey booked once (+5000)', me.get('points') == base0 + 5000, (base0, me.get('points')))
    s, r, _ = call('POST', '/api/orders/package', {'items': [{'vertical': 'HOTEL', 'quoteId': quote()['quoteId']}], 'loyaltyPoints': 150}, cust)
    check('points not in 100 steps rejected LOYALTY_STEP', s == 422 and err(r) == 'LOYALTY_STEP', (s, err(r)))
    s, r, _ = call('POST', '/api/orders/package', {'items': [{'vertical': 'HOTEL', 'quoteId': quote()['quoteId']}], 'loyaltyPoints': 100}, cust)
    check('hotel order with 100 points 201', s == 201, (s, err(r)))
    lo = data(r) or {}
    if lo:
        car.order_ids.append(lo['id'])
        it = lo['items'][0]
        check('item carries 100 points as a PLATFORM discount of 1,00 TL', it.get('loyaltyPoints') == 100
              and it.get('discountFundedBy') == 'PLATFORM' and float(it['discountAmount']) >= 1.0
              and abs(float(it['grossAmount']) - float(it['discountAmount']) - float(it['unitAmount'])) < 0.005, it)
        me = data(call('GET', '/api/customers/me/loyalty', token=cust)[1]) or {}
        check('hold: 100 points moved to held', me.get('points') == base0 + 4900 and me.get('heldPoints') == 100, (base0, me.get('points'), me.get('heldPoints')))
        s, r, _ = call('POST', f'/api/payments/orders/{lo["id"]}/intent', None, cust)
        li = data(r) or {}
        check('intent amount = discounted total', s in (200, 201) and float(li.get('amount', 0)) == float(lo['totalAmount']), (s, li))
        s, r, _ = call('POST', f'/api/payments/intents/{li.get("id")}/confirm', {'paymentToken': 'TEST_OK'}, cust)
        me = data(call('GET', '/api/customers/me/loyalty', token=cust)[1]) or {}
        check('capture commits: 100 spent, 0 held', me.get('points') == base0 + 4900 and me.get('heldPoints') == 0, (base0, me.get('points'), me.get('heldPoints')))
        lines = [e['type'] for e in data(call('GET', f'/api/customers/me/loyalty/orders/{lo["id"]}', token=cust)[1]) or []]
        check('order entries HOLD, COMMIT', lines[:2] == ['HOLD', 'COMMIT'], lines)
        esc = psql('payment_db', f"SELECT discount_funded_by FROM escrow_items WHERE order_id='{lo['id']}'")
        check('escrow books the points as PLATFORM discount (partner payout unchanged)', esc == 'PLATFORM', esc)
        s, r, _ = call('POST', f'/api/orders/{lo["id"]}/cancel', None, cust)
        refund = psql('package_booking_db', f"SELECT coalesce(refund_amount, 0) FROM order_items WHERE order_id='{lo['id']}'")
        me = data(call('GET', '/api/customers/me/loyalty', token=cust)[1]) or {}
        if float(refund or 0) > 0:
            check('refund returns the points share', me.get('points', 0) > base0 + 4900, (base0, refund, me.get('points')))
        else:
            check('0 TL refund returns no points', me.get('points') == base0 + 4900, (base0, refund, me.get('points')))
    s, r, _ = call('POST', '/api/orders/package', {'items': [{'vertical': 'HOTEL', 'quoteId': quote()['quoteId']}], 'loyaltyPoints': 200}, cust)
    uo = data(r) or {}
    if s == 201 and uo:
        car.order_ids.append(uo['id'])
        before_rel = (data(call('GET', '/api/customers/me/loyalty', token=cust)[1]) or {}).get('points', 0)
        call('POST', f'/api/orders/{uo["id"]}/cancel', None, cust)
        me = data(call('GET', '/api/customers/me/loyalty', token=cust)[1]) or {}
        check('unpaid cancel releases the held points', me.get('points') == before_rel + 200 and me.get('heldPoints') == 0,
              (before_rel, me.get('points'), me.get('heldPoints')))
    else:
        check('second points order 201', False, (s, err(r)))

    print('\n=== admin orders list ===')
    s, r, _ = call('GET', '/api/admin/orders?vertical=CAR&status=CONFIRMED&size=100', token=admin)
    page = data(r) or {}
    row = next((o for o in page.get('items', []) if o['id'] == oid), None)
    check('admin list contains the order', s == 200 and row is not None, (s, page.get('total')))
    if row:
        check('row has items, totals, payment state', len(row['items']) == 2 and row['paymentState'] == 'PAID'
              and float(row['totalAmount']) == float(order['totalAmount']), row)
    s, _, _ = call('GET', '/api/admin/orders', token=cust)
    check('customer gets 403 on admin orders', s == 403, s)
    s, _, _ = call('GET', '/api/admin/orders')
    check('anonymous gets 401', s == 401, s)

    print('\n=== legacy deprecation header ===')
    s, _, h = call('GET', '/api/bookings', token=admin)
    check('legacy /api/bookings has Deprecation header', h.get('Deprecation') == 'true', (s, h.get('Deprecation')))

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
        hotel_cleanup()
