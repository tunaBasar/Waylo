#!/usr/bin/env python3
"""Live acceptance of DECISIONS-3112-CONTRACT.md 5.1 and 5.4 (amenities and accessibility, the amenities filter).
CANLI-KONTROL-51 rows 5.1 and 5.4.

  5.1 the public catalogue has the seven groups with Turkish and English names, "Kaplıca (termal)" and the accessibility
      codes; a hotel stores hotel and room type codes and the three access numbers; a hotel code on a room type, an
      unknown code or a negative number is INVALID_AMENITY; another organization cannot write; a hotel without
      accessibility codes reports accessibilityEntered false (the page then shows "Bu otel erişilebilirlik bilgisi girmedi.")
  5.4 search and discover with `amenities` keep only hotels with all codes; an unknown code is 400 INVALID_AMENITY;
      in a dated search a room level code counts only for offers of such a room (the cheapest offer becomes that room)
No money moves in this script.

  python3 scripts/test-amenities.py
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
GROUPS = {'GENERAL', 'POOL_WELLNESS', 'FAMILY', 'ROOM', 'FOOD', 'BUSINESS', 'ACCESSIBILITY'}
ACCESS = {'step_free_entrance', 'ramp', 'elevator', 'accessible_room', 'grab_bar_bathroom', 'accessible_parking',
          'braille_signage', 'hearing_loop', 'guide_dog_welcome', 'visual_alarm'}


def put(tok, h, body):
    return call('PUT', f"/api/hotels/{h['id']}/amenities", body, tok)


def ids(resp):
    return {x.get('id') for x in (data(resp) or [])}


def main():
    tag = uuid.uuid4().hex[:8]
    u = {k: (f'amen-{k}-{tag}@example.test', 'Am1' + secrets.token_urlsafe(16)) for k in ('partner', 'other')}
    for e, pw in u.values():
        co.register(e, pw)
        psql('auth_db', f"UPDATE users SET email_verified = true WHERE email = '{e}'")
        time.sleep(13)
    t = {k: co.login(e, pw) for k, (e, pw) in u.items()}
    t['admin'] = co.login(co.env_value('WAYLO_BOOTSTRAP_ADMIN_EMAIL'), co.env_value('WAYLO_BOOTSTRAP_ADMIN_PASSWORD'))

    print('\n=== 5.1 catalogue ===')
    s, b, _ = call('GET', '/api/hotels/amenity-catalogue')
    cat = data(b) or []
    by = {c['code']: c for c in cat}
    check('catalogue is public', s == 200 and cat, s)
    check('seven groups', {c['group'] for c in cat} == GROUPS, sorted({c['group'] for c in cat}))
    check('every entry has a Turkish and an English name', all(c.get('nameTr') and c.get('nameEn') for c in cat))
    check('"Kaplıca (termal)" is in Havuz ve sağlık', by.get('thermal_spa', {}).get('nameTr') == 'Kaplıca (termal)'
          and by['thermal_spa']['group'] == 'POOL_WELLNESS', by.get('thermal_spa'))
    check('all ten accessibility codes', ACCESS <= {c['code'] for c in cat if c['group'] == 'ACCESSIBILITY'},
          ACCESS - set(by))

    org = hh.make_org(co, t['admin'], t['partner'], 'amen')
    hotel_orgs.append(org)
    nights = hh.nights_from(70, 2)
    a = hh.make_hotel(co, t['admin'], t['partner'], org, nights, label='P')
    b_ = hh.make_hotel(co, t['admin'], t['partner'], org, nights, label='Q')
    b_['city'] = a['city']
    psql('hotel_db', f"UPDATE hotels SET city='{a['city']}' WHERE id='{b_['id']}'")
    # the accessible room is the dearer one, so without the filter the cheapest offer is the plain room
    call('PUT', f"/api/hotels/{a['id']}/rates", {'items': [{'roomTypeId': a['room2']['id'], 'ratePlanId': a['plan']['id'],
                                                           'stayDate': n, 'occupancy': 2, 'currency': 'TRY', 'amount': 1500}
                                                          for n in nights]}, t['partner'])

    print('\n=== 5.1 hotel and room codes ===')
    s, g, _ = call('GET', f"/api/hotels/{a['id']}/amenities")
    check('a hotel without data: accessibilityEntered false', s == 200 and (data(g) or {}).get('accessibilityEntered') is False,
          (s, data(g)))
    body = {'hotelCodes': ['free_wifi', 'thermal_spa', 'step_free_entrance', 'elevator'],
            'roomTypes': [{'roomTypeId': a['room2']['id'], 'codes': ['accessible_room', 'grab_bar_bathroom']}],
            'accessibleRooms': 2, 'narrowestDoorCm': 85, 'entranceSteps': 0}
    s, r, _ = put(t['partner'], a, body)
    v = data(r) or {}
    check('the hotel saves hotel and room codes', s == 200 and set(v.get('hotelCodes') or []) == set(body['hotelCodes']), (s, err(r)))
    rt = {x['roomTypeId']: set(x.get('codes') or []) for x in v.get('roomTypes') or []}
    check('room codes on the accessible room only', rt.get(a['room2']['id']) == {'accessible_room', 'grab_bar_bathroom'}
          and not rt.get(a['room']['id']), rt)
    check('the three access numbers are stored', v.get('access') == {'accessibleRooms': 2, 'narrowestDoorCm': 85, 'entranceSteps': 0},
          v.get('access'))
    check('accessibilityEntered true now', v.get('accessibilityEntered') is True)
    s, r, _ = put(t['partner'], a, dict(body, hotelCodes=['accessible_room']))
    check('a room code at hotel level: INVALID_AMENITY', s == 400 and err(r) == 'INVALID_AMENITY', (s, err(r)))
    s, r, _ = put(t['partner'], a, dict(body, hotelCodes=['jacuzzi_on_the_moon']))
    check('an unknown code: INVALID_AMENITY', s == 400 and err(r) == 'INVALID_AMENITY', (s, err(r)))
    s, r, _ = put(t['partner'], a, dict(body, entranceSteps=-1))
    check('a negative number: INVALID_AMENITY', s == 400 and err(r) == 'INVALID_AMENITY', (s, err(r)))
    s, r, _ = put(t['partner'], a, dict(body, roomTypes=[{'roomTypeId': b_['room']['id'], 'codes': ['balcony']}]))
    check('a room type of another hotel: INVALID_AMENITY', s == 400 and err(r) == 'INVALID_AMENITY', (s, err(r)))
    s, r, _ = put(t['other'], a, body)
    check('another organization cannot write', s in (403, 404), s)
    check('the refused writes changed nothing', set((data(call('GET', f"/api/hotels/{a['id']}/amenities")) or {}).get('hotelCodes') or [])
          == set(body['hotelCodes']))
    put(t['partner'], b_, {'hotelCodes': ['free_wifi'], 'roomTypes': []})

    print('\n=== 5.4 filter ===')
    city = a['city']
    # the public projection caches the active organizations for 30 s (hotel.public-projection.org-cache-ttl-seconds):
    # under traffic a just approved organization shows up within that time, so wait for the hotel page first
    for _ in range(45):
        if call('GET', f"/api/hotels/{a['id']}")[0] == 200:
            break
        time.sleep(1)
    s, r, _ = call('GET', f'/api/hotels/search?city={city}&amenities=free_wifi')
    check('free_wifi: both hotels', ids(r) == {a['id'], b_['id']}, ids(r))
    s, r, _ = call('GET', f'/api/hotels/search?city={city}&amenities=free_wifi,thermal_spa')
    check('free_wifi and thermal_spa: only the hotel with both (all of them)', ids(r) == {a['id']}, ids(r))
    s, r, _ = call('GET', f'/api/hotels/search?city={city}&amenities=free_wifi&amenities=elevator')
    check('repeated parameters work the same', ids(r) == {a['id']}, ids(r))
    s, r, _ = call('GET', f'/api/hotels/search?city={city}&amenities=nope')
    check('unknown code in the filter: 400 INVALID_AMENITY', s == 400 and err(r) == 'INVALID_AMENITY', (s, err(r)))
    s, r, _ = call('GET', f'/api/hotels/discover?city={city}&from={nights[0]}&days=2&adults=2&amenities=thermal_spa')
    check('discover with the filter: only that hotel', s == 200 and ids(r) == {a['id']}, (s, ids(r)))
    q = f'/api/hotels/search?city={city}&checkIn={nights[0]}&checkOut={nights[1]}&adults=2'
    s, r, _ = call('GET', q)
    plain = next((x for x in data(r) or [] if x.get('id') == a['id']), {})
    check('dated search without the filter: the cheapest offer is the plain room',
          (plain.get('cheapestOffer') or {}).get('roomTypeName') == a['room']['name'], plain.get('cheapestOffer'))
    s, r, _ = call('GET', q + '&amenities=accessible_room')
    items = data(r) or []
    acc = next((x for x in items if x.get('id') == a['id']), {})
    check('dated search with a room code: only that hotel', {x.get('id') for x in items} == {a['id']}, [x.get('id') for x in items])
    check('the offer counts only the accessible room (1500 a night)', (acc.get('cheapestOffer') or {}).get('roomTypeName')
          == a['room2']['name'], acc.get('cheapestOffer'))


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
