"""Shared hotel fixture for the DECISIONS-3112 section 4 and 5 acceptance scripts.

make_hotel(...) creates an approved hotel organization (or adds a hotel to one), two room types, one rate plan, inventory and
prices on the given nights, approved documents and a published hotel. Everything is removed by org_cleanup.delete_org_rows.
Reuses call/psql/data of test-car-order.py, which the caller passes in as `co`.
"""
import datetime
import uuid

import hotel_documents


def make_org(co, admin, partner, name):
    org = co.data(co.call('POST', '/api/organizations', {'name': f'{name}-{uuid.uuid4().hex[:6]}', 'businessType': 'HOTEL',
                                                          'legalType': 'COMPANY'}, partner))['id']
    co.call('POST', f'/api/admin/organizations/{org}/approve', token=admin)
    return org


def make_hotel(co, admin, partner, org, nights, allotment=5, amount=1000.00, label='H'):
    """Returns dict(id, room, room2, plan, nights). room and room2 are dicts with id; allotment and price on every night."""
    city = f'D3{uuid.uuid4().hex[:6]}'
    hotel = co.data(co.call('POST', '/api/hotels', {'name': f'D3112 {label} test hotel', 'city': city, 'country': 'TR',
                                                     'address': 'Test only', 'starRating': 3, 'organizationId': org}, partner))['id']
    rooms = []
    for code in ('DBL', 'ACC'):
        rooms.append(co.data(co.call('POST', f'/api/hotels/{hotel}/room-types',
                                     {'code': f'{label}_{code}', 'name': f'{label} {code}', 'maxAdults': 2, 'maxChildren': 0,
                                      'maxOccupancy': 2}, partner)))
    plan = co.data(co.call('POST', f'/api/hotels/{hotel}/rate-plans',
                           {'code': f'{label}_FLEX', 'name': f'{label} flex', 'mealPlan': 'BREAKFAST',
                            'cancellationPolicy': 'FREE_CANCELLATION', 'freeCancellationDaysBefore': 2}, partner))
    co.call('PUT', f'/api/hotels/{hotel}/inventory', {'items': [
        {'roomTypeId': r['id'], 'stayDate': n, 'allotment': allotment, 'expectedVersion': None} for r in rooms for n in nights],
        'reason': 'D3112 acceptance fixture'}, partner)
    co.call('PUT', f'/api/hotels/{hotel}/rates', {'items': [
        {'roomTypeId': r['id'], 'ratePlanId': plan['id'], 'stayDate': n, 'occupancy': 2, 'currency': 'TRY', 'amount': amount}
        for r in rooms for n in nights]}, partner)
    hotel_documents.ensure_hotel_documents('http://localhost:8080', hotel_documents.bearer(partner),
                                           hotel_documents.bearer(admin), org, hotel)
    s, body, _ = co.call('POST', f'/api/hotels/{hotel}/publication-requests', {}, partner)
    rid = ((body or {}).get('data') or {}).get('id')
    s2, _, _ = co.call('POST', f'/api/admin/hotel-publications/{rid}/decisions',
                       {'decision': 'APPROVE_AND_PUBLISH', 'expectedVersion': 0}, admin)
    co.check(f'hotel {label} published', s in (200, 201) and s2 == 200, (s, s2))
    return {'id': hotel, 'city': city, 'room': rooms[0], 'room2': rooms[1], 'plan': plan, 'nights': nights}


def nights_from(days_ahead, count):
    start = datetime.date.today() + datetime.timedelta(days=days_ahead)
    return [(start + datetime.timedelta(days=i)).isoformat() for i in range(count)]


def next_day(iso):
    return (datetime.date.fromisoformat(iso) + datetime.timedelta(days=1)).isoformat()


def quote(co, cust, h, check_in, check_out, room=None):
    return co.data(co.call('POST', '/api/quotes', {'hotelId': h['id'], 'roomTypeId': (room or h['room'])['id'],
                                                    'ratePlanId': h['plan']['id'], 'checkIn': check_in, 'checkOut': check_out,
                                                    'rooms': 1, 'adults': 2, 'childrenAges': []}, cust)[1]) or {}


def order_and_pay(co, cust, h, check_in, check_out, room=None):
    """Quote, hotel order, payment. Returns (status_of_order_create, order dict, paid bool)."""
    q = quote(co, cust, h, check_in, check_out, room)
    if not q.get('quoteId'):
        return 0, {}, False
    s, b, _ = co.call('POST', '/api/orders/package', {'items': [{'vertical': 'HOTEL', 'quoteId': q['quoteId']}]}, cust)
    o = co.data(b) or {}
    if not o.get('id'):
        return s, o, False
    co.order_ids.append(o['id'])
    _s, ib, _ = co.call('POST', f"/api/payments/orders/{o['id']}/intent", None, cust)
    i = co.data(ib) or {}
    ps, _, _ = co.call('POST', f"/api/payments/intents/{i.get('id')}/confirm", {'paymentToken': 'TEST_OK'}, cust)
    return s, o, ps == 200


def available(co, hotel_id, room_id, night):
    v = co.psql('hotel_db', f"SELECT allotment - out_of_service - held - confirmed - own_sold FROM daily_inventory WHERE hotel_id='{hotel_id}' AND room_type_id='{room_id}' "
                            f"AND stay_date='{night}'")
    return int(v) if v not in (None, '') else None
