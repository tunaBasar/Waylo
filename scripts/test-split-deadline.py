#!/usr/bin/env python3
"""Live acceptance of the D153 split deadline on the API.

A bus leaving tomorrow morning: the split deadline is 2 hours before the departure. A hotel for tonight: the deadline is
20:00 (Europe/Istanbul) when the split starts before 19:00, otherwise 409 SPLIT_TOO_LATE. Own fixtures (the bus company of
test-bus-guardian-blocks.py, a hotel of its own), removed at the end. Exit code 0 only when every check passed.

  python3 scripts/test-split-deadline.py
"""
import datetime
import importlib.util
import pathlib
import sys
import uuid
from zoneinfo import ZoneInfo

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import hotel_documents as bt  # noqa: E402
import hotel_helper  # noqa: E402
import split_helper  # noqa: E402
import org_cleanup  # noqa: E402

_spec = importlib.util.spec_from_file_location('bus_blocks', HERE / 'test-bus-guardian-blocks.py')
gb = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(gb)
tb = gb.tb
call, check, data, psql = tb.call, tb.check, tb.data, tb.psql
_tps = importlib.util.spec_from_file_location('tp', HERE / 'test-payments.py')
tp = importlib.util.module_from_spec(_tps)
_tps.loader.exec_module(tp)
IST = ZoneInfo('Europe/Istanbul')


def instant(v):
    return datetime.datetime.fromisoformat(str(v).replace('Z', '+00:00'))


def split(order_id, owner, friend_id):
    return call('POST', f'/api/orders/{order_id}/split', {'participantIds': [friend_id]}, owner)


def friend_of(f):
    fe, fp = gb.register('sd-friend')
    friend = tb.login(fe, fp)
    check('customer and friend are friends', split_helper.make_friends(f['cust'], friend, fe))
    return tb.jwt_sub(friend)


def bus_part(f, friend_id):
    print('\n=== bus tomorrow morning: deadline 2 hours before the departure ===')
    tomorrow = datetime.datetime.now(IST).date() + datetime.timedelta(days=1)
    bus = data(call('GET', f['P'] + '/buses', token=f['partner'])) or []
    bus_id = (bus if isinstance(bus, list) else bus.get('content', []))[0]['id']
    # the three terminals of the fixture (cities GA/GB/GC + tag), the same stops moved to tomorrow 09:00
    term = []
    for city in tb.cities[-3:]:
        found = data(call('GET', f'/api/bus-terminals?q={city}')) or []
        term.append(next((x['id'] for x in found if x.get('city') == city), None))
    dep = datetime.datetime.combine(tomorrow, datetime.time(9, 0))
    at = lambda h, m=0: (dep + datetime.timedelta(hours=h, minutes=m)).isoformat(timespec='seconds')
    moved = [{'terminalId': term[0], 'arrivalAt': at(0), 'departureAt': at(0)},
             {'terminalId': term[1], 'arrivalAt': at(3), 'departureAt': at(3, 15)},
             {'terminalId': term[2], 'arrivalAt': at(7), 'departureAt': at(7)}]
    s, b = call('POST', f['P'] + '/trips', {'busId': bus_id, 'code': 'SD' + uuid.uuid4().hex[:5], 'currency': 'TRY', 'stops': moved,
                                           'fares': [{'fromSeq': 0, 'toSeq': 2, 'price': 600}, {'fromSeq': 0, 'toSeq': 1, 'price': 350},
                                                     {'fromSeq': 1, 'toSeq': 2, 'price': 300}]}, f['partner'])
    check('trip tomorrow 09:00 created', s == 201 and all(term), (s, b, term))
    if s != 201:
        return
    f2 = dict(f, trip=b['data']['id'])
    s, r, o = gb.order(f2, [gb.person(1, 'Ali Veli', gb.ADULT), gb.person(2, 'Ece Veli', gb.ADULT)])
    check('bus order for tomorrow morning', bool(o.get('id')), (s, r))
    if not o.get('id'):
        return
    s, r = split(o['id'], f['cust'], friend_id)
    sp = data((s, r)) or {}
    want = dep.replace(tzinfo=IST) - datetime.timedelta(hours=2)
    got = instant(sp['deadlineAt']) if sp.get('deadlineAt') else None
    check(f'split deadline is 07:00 Istanbul tomorrow ({got.astimezone(IST) if got else None})', s in (200, 201) and got == want, (s, r))


def hotel_part(f, friend_id):
    print('\n=== hotel tonight: deadline 20:00 when split before 19:00, else 409 SPLIT_TOO_LATE ===')
    admin, owner = f['admin'], f['partner']
    s, b = call('POST', '/api/organizations', {'name': f'sd-hotel-{uuid.uuid4().hex[:6]}', 'businessType': 'HOTEL', 'legalType': 'COMPANY'}, owner)
    org = b['data']['id']
    s, b = call('POST', '/api/hotels', {'name': 'Bölüşme süresi test oteli', 'city': f'SD{uuid.uuid4().hex[:6]}', 'country': 'TR',
                                        'address': 'Test only', 'starRating': 3, 'organizationId': org,
                                        'description': 'Bölüşme süresi testi için otel, yalnız test.'}, owner)
    hotel = b['data']['id']
    HOTELS.append((hotel, org))
    call('POST', f'/api/admin/organizations/{org}/approve', token=admin)
    room = data(call('POST', f'/api/hotels/{hotel}/room-types', {'code': 'SD_DBL', 'name': 'SD double', 'maxAdults': 2,
                                                                  'maxChildren': 0, 'maxOccupancy': 2}, owner))
    plan = data(call('POST', f'/api/hotels/{hotel}/rate-plans', {'code': 'SD_FLEX', 'name': 'SD flex', 'mealPlan': 'BREAKFAST',
                                                                  'cancellationPolicy': 'NON_REFUNDABLE'}, owner))
    now = datetime.datetime.now(IST)
    today = now.date()
    nights = [today.isoformat(), (today + datetime.timedelta(days=1)).isoformat()]
    call('PUT', f'/api/hotels/{hotel}/inventory', {'items': [{'roomTypeId': room['id'], 'stayDate': n, 'allotment': 5, 'expectedVersion': None}
                                                            for n in nights], 'reason': 'split deadline fixture'}, owner)
    call('PUT', f'/api/hotels/{hotel}/rates', {'items': [{'roomTypeId': room['id'], 'ratePlanId': plan['id'], 'stayDate': n, 'occupancy': 2,
                                                          'currency': 'TRY', 'amount': 1000.00} for n in nights]}, owner)
    bt.ensure_hotel_documents(tb.BASE, bt.bearer(owner), bt.bearer(admin), None, hotel)
    hotel_helper.add_publication_photos(tb.BASE, bt.bearer(owner), hotel)
    sub = data(call('POST', f'/api/hotels/{hotel}/publication-requests', {}, owner))
    call('POST', f'/api/admin/hotel-publications/{sub["id"]}/decisions', {'decision': 'APPROVE_AND_PUBLISH', 'expectedVersion': sub.get('version', 0)}, admin)
    call('POST', '/api/admin/commission-rates', {'vertical': 'HOTEL', 'supplierOrganizationId': org, 'rate': 0.1}, admin)
    q = data(call('POST', '/api/quotes', {'hotelId': hotel, 'roomTypeId': room['id'], 'ratePlanId': plan['id'], 'checkIn': nights[0],
                                          'checkOut': nights[1], 'rooms': 1, 'adults': 2, 'childrenAges': []}, f['cust'])) or {}
    o = data(call('POST', '/api/orders/hotel', {'quoteId': q.get('quoteId')}, f['cust'])) or {}
    check('hotel order for tonight', bool(o.get('id')), q)
    if not o.get('id'):
        return
    tb.order_ids.append(o['id'])
    now = datetime.datetime.now(IST)
    s, r = split(o['id'], f['cust'], friend_id)
    if now.hour < 19:
        got = instant((data((s, r)) or {}).get('deadlineAt') or '1970-01-01T00:00:00Z')
        want = datetime.datetime.combine(today, datetime.time(20, 0), IST)
        check(f'before 19:00: split deadline is 20:00 tonight ({got.astimezone(IST)})', s in (200, 201) and got == want, (s, r))
    else:
        check(f'at {now:%H:%M}: split refused with 409 SPLIT_TOO_LATE', s == 409 and tb.err((s, r)) == 'SPLIT_TOO_LATE', (s, r))


HOTELS = []


def main():
    org_cleanup.purge_junk_bus_terminals()
    f = gb.fixture()
    friend_id = friend_of(f)
    bus_part(f, friend_id)
    hotel_part(f, friend_id)


def cleanup():
    for hotel, org in HOTELS:
        tp.cleanup(hotel, org, [], [])  # the hotel and its org; orders, payments and accounts go in gb.cleanup
    gb.cleanup()


if __name__ == '__main__':
    try:
        main()
    finally:
        cleanup()
    failed = [n for n, ok in tb.results if not ok]
    print(f"\nRESULT: {len(tb.results) - len(failed)} passed, {len(failed)} failed")
    sys.exit(1 if failed else 0)
