"""Shared hotel fixture for the DECISIONS-3112 section 4 and 5 acceptance scripts.

make_hotel(...) creates an approved hotel organization (or adds a hotel to one), two room types, one rate plan, inventory and
prices on the given nights, approved documents and a published hotel. Everything is removed by org_cleanup.delete_org_rows.
Reuses call/psql/data of test-car-order.py, which the caller passes in as `co`.
"""
import datetime
import struct
import uuid
import zlib

import hotel_documents

# D137: HOTEL_INCOMPLETE refuses a publication request without a description or with fewer than 3 photos that are not
# rejected. Scripts put this description into POST /api/hotels and call add_publication_photos before submitting.
PUBLICATION_DESCRIPTION = 'Test otel: deniz manzarali odalar, kahvalti, otopark. Yalniz otomatik testler icin.'
PUBLICATION_PHOTOS = 3


def _png(w, h, rgb):
    """A valid PNG of one colour, at least 800x600 (MediaFiles.MIN_WIDTH/HEIGHT); the colour differs per photo."""
    def chunk(t, d):
        c = struct.pack('>I', len(d)) + t + d
        return c + struct.pack('>I', zlib.crc32(t + d) & 0xFFFFFFFF)
    row = b'\x00' + bytes(rgb) * w
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0))
            + chunk(b'IDAT', zlib.compress(row * h, 9)) + chunk(b'IEND', b''))


def add_publication_photos(base, owner_headers, hotel_id, count=PUBLICATION_PHOTOS):
    """Uploads `count` photos through the normal POST /api/hotels/{id}/media as the hotel owner. Returns the media ids.
    owner_headers: hotel_documents.bearer(token). Raises RuntimeError on any other answer than 201."""
    ids = []
    for i in range(count):
        boundary = '----hotelphoto' + uuid.uuid4().hex
        body = (f'--{boundary}\r\nContent-Disposition: form-data; name="caption"\r\n\r\nTest fotograf {i + 1}\r\n'
                f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="test-{i + 1}.png"\r\n'
                'Content-Type: image/png\r\n\r\n').encode() + _png(800, 600, (40 + 60 * i, 120, 200 - 50 * i)) + \
            f'\r\n--{boundary}--\r\n'.encode()
        status, parsed = hotel_documents._request('POST', f'{base}/api/hotels/{hotel_id}/media', owner_headers, body,
                                                  'multipart/form-data; boundary=' + boundary)
        if status != 201:
            raise RuntimeError(f'hotel photo upload {i + 1} -> {status}')
        ids.append(hotel_documents._unwrap(parsed)['id'])
    return ids


def make_publishable(base, owner_token, admin_token, org_id, hotel_id):
    """Documents approved and 3 photos: with a description from PUBLICATION_DESCRIPTION the hotel can be submitted."""
    hotel_documents.ensure_hotel_documents(base, hotel_documents.bearer(owner_token), hotel_documents.bearer(admin_token),
                                           org_id, hotel_id)
    return add_publication_photos(base, hotel_documents.bearer(owner_token), hotel_id)


def make_org(co, admin, partner, name):
    org = co.data(co.call('POST', '/api/organizations', {'name': f'{name}-{uuid.uuid4().hex[:6]}', 'businessType': 'HOTEL',
                                                          'legalType': 'COMPANY'}, partner))['id']
    co.call('POST', f'/api/admin/organizations/{org}/approve', token=admin)
    return org


def make_hotel(co, admin, partner, org, nights, allotment=5, amount=1000.00, label='H'):
    """Returns dict(id, room, room2, plan, nights). room and room2 are dicts with id; allotment and price on every night."""
    city = f'D3{uuid.uuid4().hex[:6]}'
    hotel = co.data(co.call('POST', '/api/hotels', {'name': f'D3112 {label} test hotel', 'city': city, 'country': 'TR',
                                                     'address': 'Test only', 'starRating': 3, 'organizationId': org,
                                                     'description': PUBLICATION_DESCRIPTION}, partner))['id']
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
    make_publishable('http://localhost:8080', partner, admin, org, hotel)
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
