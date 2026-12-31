#!/usr/bin/env python3
"""Live acceptance of DUFFEL-ADAPTER-CONTRACT.md section 8 (the architect runs it once DUFFEL_ACCESS_TOKEN is in .env).

Duffel test mode only ("duffel_test_" token; every Duffel offer testMode=true, testAirline only for Duffel Airways "ZZ"). The token is read by the services from .env and never
read, printed or logged here. Prints PASS/FAIL lines and "RESULT n/m"; deletes nothing it did not create.

  python3 scripts/test-duffel.py                 # adapter on: search, re-price, hold, pay, PNR, tax, cancel quote/confirm
  python3 scripts/test-duffel.py --adapter-off   # stack started with a blank token: INTERNAL offers only
  python3 scripts/test-duffel.py --seats         # SEAT-MAP-CONTRACT.md 6: seat map, a ZZ order with a seat, ticket
  python3 scripts/test-duffel.py --group         # DUFFEL-PASSENGERS-BAGS-CONTRACT.md 5: 2 adults, a seat each, a bag
  python3 scripts/test-duffel.py --family        # FLIGHT-CHILDREN-CONTRACT.md 6: adult + child 8 + infant 1, Duffel and INTERNAL

Needs: gateway, flight-seat-inventory, package-booking, payment, pricing up; a DUFFEL supplier balance top-up (recorded
here as "Duffel test bakiyesi" when missing); the flight seller organization configured (test-flight-order.py).
"""
import datetime
import importlib.util
import pathlib
import secrets
import sys
import time
import uuid

HERE = pathlib.Path(__file__).resolve().parent


def load(name, file):
    spec = importlib.util.spec_from_file_location(name, HERE / file)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


car = load('car_order', 'test-car-order.py')
call, data, err, psql = car.call, car.data, car.err, car.psql
results = []


def check(name, ok, detail=None):
    results.append((name, bool(ok)))
    print(('PASS ' if ok else 'FAIL ') + name + ('' if ok or detail is None else f'  -> {str(detail)[:300]}'))


def day(n):
    return (datetime.date.today() + datetime.timedelta(days=n)).isoformat()


def search(frm, to, date):
    s, r, h = call('GET', f'/api/flight-offers?from={frm}&to={to}&date={date}&adults=1')
    offers = (r or {}).get('data') or [] if isinstance(r, dict) else []
    return s, offers, h


def passenger(offer):
    p = {'passengerFirstName': 'Çağlar', 'passengerLastName': 'Öztürk', 'passengerGender': 'MALE',
         'passengerBirthDate': '1990-01-02', 'passengerEmail': 'yolcu-duffel@example.test', 'passengerPhone': '+905321234567'}
    if 'PASSPORT' in (offer.get('passengerFields') or []):
        p.update({'passportNumber': 'U' + str(secrets.randbelow(10 ** 7)).zfill(7), 'passportCountry': 'TR',
                  'passportExpiry': day(3 * 365)})
    return p


def adapter_off():
    print('\n=== adapter off: INTERNAL offers only ===')
    s, offers, h = search('IST', 'AYT', day(14))
    check('search 200', s == 200, s)
    check('no DFL. offers', all(not o['offerId'].startswith('DFL.') for o in offers), [o['offerId'][:12] for o in offers])
    s, r, _ = call('GET', '/api/flight-places?q=lon')
    check('places 200 without Duffel cities', s == 200 and all(p.get('countryCode') == 'TR' for p in (r.get('data') or [])), r)


def section(name, fn, *args):
    """Runs one section; a crash is a FAIL line and the next section still runs."""
    try:
        return fn(*args)
    except Exception as e:  # noqa: BLE001
        check(f'{name} ran to the end', False, f'{type(e).__name__}: {e}')
        return None


def place(cust, offer, seats=None):
    body = {'offerId': offer['offerId'], **passenger(offer)}
    if seats:
        body['seats'] = seats
    s, r, _ = call('POST', '/api/orders/flight', body, cust)
    return s, r


def buy(cust, offer, fallbacks=(), pay=True, seats=None):
    """409 FARE_CHANGED: re-price the offer and retry once; changed again -> a ZZ (Duffel Airways) offer."""
    s, r = place(cust, offer, seats)
    if s == 409 and err(r) == 'FARE_CHANGED':
        print(f'  fare changed on {offer["flightNumber"]}: re-pricing and retrying once')
        rs, rr, _ = call('GET', f'/api/flight-offers/{offer["offerId"]}')
        offer = data(rr) if rs == 200 and data(rr) else offer
        s, r = place(cust, offer, seats)
    if s == 409 and err(r) == 'FARE_CHANGED':
        zz = next((o for o in fallbacks if o.get('airlineIata') == 'ZZ' and o['offerId'] != offer['offerId']), None)
        if zz:
            print(f'  fare changed again: trying Duffel Airways {zz["flightNumber"]}')
            offer = zz
            s, r = place(cust, offer, seats)
    check(f'order {offer["flightNumber"]} 201', s == 201, (s, err(r)))
    if s != 201:
        return None
    order = data(r)
    car.order_ids.append(order['id'])
    if not pay:
        return data(call('GET', f'/api/orders/{order["id"]}', token=cust)[1])
    s, r, _ = call('POST', f'/api/payments/orders/{order["id"]}/intent', None, cust)
    iid = data(r)['id']
    s, r, _ = call('POST', f'/api/payments/intents/{iid}/confirm', {'paymentToken': 'TEST_OK'}, cust)
    check('payment 200', s == 200, (s, err(r)))
    return data(call('GET', f'/api/orders/{order["id"]}', token=cust)[1])


def duffel_balance(admin):
    return float((next((a for a in data(call('GET', '/api/admin/supplier-accounts', token=admin)[1]) or []
                        if a.get('supplier') == 'DUFFEL'), {}) or {}).get('balance') or 0)


def prepare():
    """Admin login, a fresh verified customer, a DUFFEL balance of at least 2000. Returns (admin, cust, balance)."""
    admin_email, admin_pw = car.env_value('WAYLO_BOOTSTRAP_ADMIN_EMAIL'), car.env_value('WAYLO_BOOTSTRAP_ADMIN_PASSWORD')
    admin = car.login(admin_email, admin_pw)
    sfx = uuid.uuid4().hex[:10]
    email, pw = f'duffel-{sfx}@example.test', 'Duf1' + secrets.token_urlsafe(16)
    car.register(email, pw)
    psql('auth_db', f"UPDATE users SET email_verified = true WHERE email = '{email}'")
    time.sleep(13)
    cust = car.login(email, pw)

    print('\n=== supplier balance ===')
    accounts = data(call('GET', '/api/admin/supplier-accounts', token=admin)[1]) or []
    duffel = next((a for a in accounts if a.get('supplier') == 'DUFFEL'), None)
    if duffel is None or float(duffel.get('balance') or 0) < 2000:
        s, r, _ = call('POST', '/api/admin/supplier-accounts/DUFFEL/topups', {'amount': 5000, 'currency': (duffel or {}).get('currency', 'USD'),
                       'reference': 'Duffel test bakiyesi', 'idempotencyKey': 'duffel-test-' + sfx}, admin)
        check('test top-up recorded', s in (200, 201), (s, err(r)))
    return admin, cust, duffel_balance(admin)


def seat_cells(seg):
    for cabin in seg.get('cabins') or []:
        for row in cabin.get('rows') or []:
            for section_ in row.get('sections') or []:
                for el in section_:
                    yield cabin, row, el


def seats_on():
    """SEAT-MAP-CONTRACT.md 6: seat map of a Duffel Airways (ZZ) offer, an order with a paid seat (free when the map has
    no paid seat), payment, ticket; the hold keeps the seat service, nothing is refused, escrow settles everything."""
    admin, cust, before = prepare()

    print('\n=== seat map ===')
    s, offers, _ = search('IST', 'LHR', day(21))
    zz_all = [o for o in offers if o.get('airlineIata') == 'ZZ' and o['offerId'].startswith('DFL.')]
    check('IST-LHR has Duffel Airways (ZZ) offers', s == 200 and zz_all, (s, [o.get('airlineIata') for o in offers]))
    internal = next((o for o in offers if not o['offerId'].startswith('DFL.')), None)
    if internal is None:
        s2, dom, _ = search('IST', 'AYT', day(21))
        internal = next((o for o in dom if not o['offerId'].startswith('DFL.')), None)
    if internal:
        s, r, _ = call('GET', f'/api/flight-offers/{internal["offerId"]}/seat-map')
        check('INTERNAL offer seat map 404 SEAT_MAP_NOT_AVAILABLE', s == 404 and err(r) == 'SEAT_MAP_NOT_AVAILABLE', (s, err(r)))
        sys.path.insert(0, str(HERE))
        from passenger_identity import flight_identity  # valid generated TCKN (INTERNAL offers need one, SHGM)
        body = {'offerId': internal['offerId'], **passenger(internal), **flight_identity(), 'nationality': 'TR',
                'seats': [{'segmentIndex': 0, 'designator': '1A'}]}
        s, r, _ = call('POST', '/api/orders/flight', body, cust)
        check('INTERNAL order with seats 422 SEATS_NOT_SUPPORTED', s == 422 and err(r) == 'SEATS_NOT_SUPPORTED', (s, err(r)))
    if not zz_all:
        return
    offer, smap = None, None
    for o in zz_all[:4]:
        s, r, _ = call('GET', f'/api/flight-offers/{o["offerId"]}/seat-map')
        if s == 200 and (data(r) or {}).get('segments'):
            offer, smap = o, data(r)
            break
    check('a ZZ offer has a seat map', smap is not None, (s, err(r) if s != 200 else 'segments: []'))
    if smap is None:
        return
    segs = smap['segments']
    check('seat map in TRY with segment details', smap.get('currency') == 'TRY' and all(
        x.get('flightNumber') and x.get('departureAirport') and x.get('arrivalAirport') for x in segs), smap.get('currency'))
    check('one seat map per segment', len(segs) == len(offer.get('segments') or [None]), (len(segs), len(offer.get('segments') or [])))
    cells = [el for _, _, el in seat_cells(segs[0])]
    seats = [el for el in cells if el.get('type') == 'SEAT']
    free = [el for el in seats if el.get('available') and float(el.get('price') or 0) == 0]
    paid = [el for el in seats if el.get('available') and float(el.get('price') or 0) > 0]
    check('seats have designators', seats and all(el.get('designator') for el in seats), len(seats))
    check('available seats are priced, unavailable ones are not', all(
        (el.get('price') is not None) == bool(el.get('available')) for el in seats))
    check('non-seat cells carry only their type', all(set(el) == {'type'} for el in cells if el.get('type') != 'SEAT'),
          [el for el in cells if el.get('type') != 'SEAT'][:3])
    print(f'  segment 0: {len(seats)} seats, {len(free)} free, {len(paid)} paid, '
          f'{sum(1 for _, row, _ in seat_cells(segs[0]) if row.get("exitRow"))} exit-row cells')
    pick = (paid or free or [None])[0]
    check('an available seat to book', pick is not None)
    if pick is None:
        return
    price = float(pick.get('price') or 0)

    print(f'\n=== order with seat {pick["designator"]} (₺{price:.2f}) ===')
    paid_order = section('seat order', buy, cust, offer, zz_all, True,
                         [{'segmentIndex': 0, 'designator': pick['designator']}])
    if not paid_order:
        return
    item = paid_order['items'][0]
    check('order CONFIRMED', paid_order['status'] == 'CONFIRMED', paid_order['status'])
    check('item price = fare + seat', abs(float(item.get('unitAmount') or 0) - float(offer['totalAmount']) - price) < 0.02,
          (item.get('unitAmount'), offer['totalAmount'], price))
    seat_no = (item.get('flight') or {}).get('seatNumber') or item.get('seatNumber')
    check('item seat number is the chosen seat', seat_no == pick['designator'], seat_no)
    item = section('ZZ ticket with seat', ticket_checks, cust, paid_order) or item
    hold = psql('flight_seat_inventory_db', "SELECT status||'|'||seats_refused||'|'||coalesce(seat_services_json,'') "
                f"FROM supplier_holds WHERE id = '{item.get('fulfillmentRef') or item.get('holdId') or ''}'")
    if not hold:
        hold = psql('flight_seat_inventory_db', "SELECT status||'|'||seats_refused||'|'||coalesce(seat_services_json,'') "
                    "FROM supplier_holds WHERE seat_services_json IS NOT NULL ORDER BY created_at DESC LIMIT 1")
    check('hold CONFIRMED, seat kept (not refused), service id stored', hold.startswith('CONFIRMED|false|')
          and pick['designator'] in hold and '"serviceId"' in hold, hold[:300])
    settled = psql('payment_db', "SELECT status||':'||coalesce(settlement_reason,'')||':'||seat_refund_amount "
                                 f"FROM escrow_items WHERE order_item_id='{item['id']}'")
    check('escrow settled to the supplier without a seat refund', settled.startswith('RELEASED:TICKETING:0'), settled)
    after = duffel_balance(admin)
    check('supplier ledger debited (fare + seat)', after < before, (before, after))


def search_n(frm, to, date, adults, cabin=None):
    s, r, _ = call('GET', f'/api/flight-offers?from={frm}&to={to}&date={date}&adults={adults}' + (f'&cabin={cabin}' if cabin else ''))
    return s, ((r or {}).get('data') or [] if isinstance(r, dict) else []), r


def person(offer, first, last, gender, birth, lead=False):
    p = {'firstName': first, 'lastName': last, 'gender': gender, 'birthDate': birth, 'nationality': 'TR'}
    if lead:
        p.update({'email': 'yolcu-duffel@example.test', 'phone': '+905321234567'})
    if 'PASSPORT' in (offer.get('passengerFields') or []):
        p.update({'passportNumber': 'U' + str(secrets.randbelow(10 ** 7)).zfill(7), 'passportCountry': 'TR',
                  'passportExpiry': day(3 * 365)})
    return p


def group_on():
    """DUFFEL-PASSENGERS-BAGS-CONTRACT.md 5: 2 adults (business when Duffel Airways offers it, else economy), one paid
    seat each and one extra bag; ordered, paid, ticketed with two ticket numbers; the hold keeps every service."""
    admin, cust, before = prepare()

    print('\n=== search: 2 adults and a cabin ===')
    s, _, r = search_n('IST', 'LHR', day(24), 2, 'ROCKET')
    check('unknown cabin 422 INVALID_CABIN', s == 422 and err(r) == 'INVALID_CABIN', (s, err(r)))
    zz, cabin, offers = [], None, []
    for c in ('BUSINESS', 'ECONOMY'):
        s, offers, _ = search_n('IST', 'LHR', day(24), 2, c)
        zz = [o for o in offers if o.get('airlineIata') == 'ZZ' and o['offerId'].startswith('DFL.')]
        if zz:
            cabin = c
            break
    check('IST-LHR has Duffel Airways offers for 2 adults', zz, (s, [o.get('airlineIata') for o in offers]))
    if not zz:
        return
    print(f'  cabin {cabin}: {len(zz)} Duffel Airways offers')
    check('offers carry adults=2 and the cabin', all(o.get('adults') == 2 and o.get('cabin') == cabin for o in zz),
          [(o.get('adults'), o.get('cabin')) for o in zz[:3]])
    check('groupTotal = 2 x totalAmount (per passenger)', all(
        abs(float(o.get('groupTotal') or 0) - 2 * float(o.get('totalAmount') or 0)) <= 0.02 for o in zz),
        [(o.get('groupTotal'), o.get('totalAmount')) for o in zz[:3]])

    offer, smap, extras = None, None, None
    for o in zz[:5]:
        s1, r1, _ = call('GET', f'/api/flight-offers/{o["offerId"]}/seat-map')
        s2, r2, _ = call('GET', f'/api/flight-offers/{o["offerId"]}/extras')
        if s1 == 200 and (data(r1) or {}).get('segments') and s2 == 200 and (data(r2) or {}).get('bags'):
            offer, smap, extras = o, data(r1), data(r2)
            break
    check('a Duffel Airways offer with a seat map and extra bags', offer is not None, (s1, s2, err(r2) if s2 != 200 else 'bags: []'))
    if offer is None:
        return
    bags = extras['bags']
    check('extras in TRY with id, passenger, kind, weight, maximum and price', extras.get('currency') == 'TRY' and all(
        b.get('id') and b.get('passengerIndex') in (0, 1) and b.get('kind') in ('CHECKED', 'CARRY_ON')
        and int(b.get('maxQuantity') or 0) >= 1 and float(b.get('price') or 0) > 0 for b in bags), bags[:2])
    print(f'  extras: {len(bags)} bag options, e.g. {bags[0].get("kind")} {bags[0].get("maxWeightKg")} kg ₺{bags[0].get("price")}')
    bag = next((b for b in bags if b.get('passengerIndex') == 0 and b.get('kind') == 'CHECKED'), bags[0])
    cells = [el for _, _, el in seat_cells(smap['segments'][0])]
    avail = [el for el in cells if el.get('type') == 'SEAT' and el.get('available')]
    paid = [el for el in avail if float(el.get('price') or 0) > 0]
    picks = (paid if len(paid) >= 2 else avail)[:2]
    check('two available seats to book', len(picks) == 2, len(avail))
    if len(picks) < 2:
        return
    services = sum(float(el.get('price') or 0) for el in picks) + float(bag['price'])

    p1 = person(offer, 'Çağlar', 'Öztürk', 'MALE', '1990-01-02', lead=True)
    p2 = person(offer, 'Ayşe', 'Yılmaz', 'FEMALE', '1992-05-14')
    s, r = place(cust, offer)
    check('one passenger for a 2-adult offer 422 PASSENGER_COUNT_MISMATCH', s == 422 and err(r) == 'PASSENGER_COUNT_MISMATCH', (s, err(r)))

    def order(o):
        body = {'offerId': o['offerId'], 'passengerFirstName': p1['firstName'], 'passengerLastName': p1['lastName'],
                'passengers': [p1, p2], 'bags': [{'id': bag['id'], 'quantity': 1}],
                'seats': [{'segmentIndex': 0, 'designator': picks[i]['designator'], 'passengerIndex': i} for i in (0, 1)]}
        return call('POST', '/api/orders/flight', body, cust)[:2]

    print(f'\n=== order: seats {picks[0]["designator"]} + {picks[1]["designator"]}, one {bag.get("kind")} bag, '
          f'services ₺{services:.2f} ===')
    s, r = order(offer)
    if s == 409 and err(r) == 'FARE_CHANGED':
        print('  fare changed: re-pricing and retrying once')
        rs, rr, _ = call('GET', f'/api/flight-offers/{offer["offerId"]}')
        offer = data(rr) if rs == 200 and data(rr) else offer
        s, r = order(offer)
    check('2-adult order 201', s == 201, (s, err(r), str(r)[:300]))
    if s != 201:
        return
    placed = data(r)
    car.order_ids.append(placed['id'])
    s, r, _ = call('POST', f'/api/payments/orders/{placed["id"]}/intent', None, cust)
    iid = data(r)['id']
    s, r, _ = call('POST', f'/api/payments/intents/{iid}/confirm', {'paymentToken': 'TEST_OK'}, cust)
    check('payment 200', s == 200, (s, err(r)))
    paid_order = data(call('GET', f'/api/orders/{placed["id"]}', token=cust)[1])
    check('order CONFIRMED', paid_order['status'] == 'CONFIRMED', paid_order['status'])
    item = paid_order['items'][0]
    check('one flight item for both passengers', len(paid_order['items']) == 1, len(paid_order['items']))
    check('item subtotal = group fare + 2 seats + bag', abs(float(item.get('subtotal') or 0) - float(offer['groupTotal']) - services) < 0.05,
          (item.get('subtotal'), item.get('unitAmount'), item.get('quantity'), offer['groupTotal'], services))
    item = section('ticket for 2 adults', ticket_checks, cust, paid_order) or item
    flight = item.get('flight') or {}
    check('two ticket numbers', len(flight.get('ticketNumbers') or []) == 2, flight.get('ticketNumbers'))
    pax = flight.get('passengers') or []
    check('order shows both passengers with their seat', len(pax) == 2 and all(
        picks[i]['designator'] in (pax[i].get('seats') or []) for i in (0, 1)), pax)
    check('the lead passenger has the bag', any(int(b.get('quantity') or 0) == 1 for b in (pax[0].get('bags') or [])) if pax else False, pax[:1])
    hold = psql('flight_seat_inventory_db', "SELECT status||'|'||seats_refused||'|'||coalesce(seat_services_json,'') "
                "FROM supplier_holds WHERE seat_services_json IS NOT NULL ORDER BY created_at DESC LIMIT 1")
    check('hold CONFIRMED with both seats and the bag, nothing refused', hold.startswith('CONFIRMED|false|')
          and all(el['designator'] in hold for el in picks) and 'BAG' in hold, hold[:400])
    settled = psql('payment_db', "SELECT status||':'||coalesce(settlement_reason,'')||':'||seat_refund_amount "
                                 f"FROM escrow_items WHERE order_item_id='{item['id']}'")
    check('escrow settled to the supplier without a services refund', settled.startswith('RELEASED:TICKETING:0'), settled)
    after = duffel_balance(admin)
    check('supplier ledger debited (fares + services)', after < before, (before, after))


def search_party(frm, to, date, adults, child_ages=(), infant_ages=()):
    q = f'/api/flight-offers?from={frm}&to={to}&date={date}&adults={adults}'
    if child_ages:
        q += '&childAges=' + ','.join(str(a) for a in child_ages)
    if infant_ages:
        q += '&infantAges=' + ','.join(str(a) for a in infant_ages)
    s, r, _ = call('GET', q)
    return s, ((r or {}).get('data') or [] if isinstance(r, dict) else []), r


def born_aged(travel_iso, years):
    """A birth date that makes the passenger `years` old (plus about two months) on the travel day."""
    t = datetime.date.fromisoformat(travel_iso)
    return (t.replace(year=t.year - years) - datetime.timedelta(days=60)).isoformat()


def family_on():
    """FLIGHT-CHILDREN-CONTRACT.md 6: Duffel Airways for 1 adult + a child (8) + an infant (1) on the adult's lap,
    ordered, paid, ticketed; then an INTERNAL family package order (child = childFare 75 %, infant free, no hold)."""
    admin, cust, before = prepare()
    date = day(27)

    print('\n=== search: 1 adult, child 8, infant 1 ===')
    s, _, r = search_party('IST', 'LHR', date, 1, (18,), (1,))
    check('child aged 18 422 INVALID_PASSENGERS (children 2-17, D119)', s == 422 and err(r) == 'INVALID_PASSENGERS', (s, err(r)))
    s, _, r = search_party('IST', 'LHR', date, 1, (), (1, 0))
    check('two infants on one adult 422 INVALID_PASSENGERS', s == 422 and err(r) == 'INVALID_PASSENGERS', (s, err(r)))
    s, offers, r = search_party('IST', 'LHR', date, 1, (8,), (1,))
    zz = [o for o in offers if o.get('airlineIata') == 'ZZ' and o['offerId'].startswith('DFL.')]
    check('IST-LHR has Duffel Airways offers for the family', s == 200 and zz, (s, err(r), [o.get('airlineIata') for o in offers]))
    if not zz:
        return
    check('offers carry 1 adult, 1 child, 1 infant', all(
        o.get('adults') == 1 and o.get('children') == 1 and o.get('infants') == 1 for o in zz),
        [(o.get('adults'), o.get('children'), o.get('infants')) for o in zz[:3]])
    offer = zz[0]
    adult = person(offer, 'Çağlar', 'Öztürk', 'MALE', '1985-03-04', lead=True)
    child = person(offer, 'Deniz', 'Öztürk', 'FEMALE', born_aged(date, 8))
    infant = person(offer, 'Ege', 'Öztürk', 'MALE', born_aged(date, 1))
    adult['type'], child['type'], infant['type'], infant['infantOf'] = 'ADULT', 'CHILD', 'INFANT', 0

    def order(o, pax, seats=None):
        body = {'offerId': o['offerId'], 'passengerFirstName': adult['firstName'], 'passengerLastName': adult['lastName'],
                'passengers': pax}
        if seats:
            body['seats'] = seats
        return call('POST', '/api/orders/flight', body, cust)[:2]

    s, r = order(offer, [adult, child, infant], [{'segmentIndex': 0, 'designator': '28C', 'passengerIndex': 2}])
    check('a seat for the infant 422 SEAT_NOT_FOR_INFANT', s == 422 and err(r) == 'SEAT_NOT_FOR_INFANT', (s, err(r)))
    s, r = order(offer, [adult, {**child, 'birthDate': born_aged(date, 12)}, infant])
    check('a 12 year old as child 422 PASSENGER_AGE_MISMATCH', s == 422 and err(r) == 'PASSENGER_AGE_MISMATCH', (s, err(r)))

    print(f'\n=== Duffel family order {offer["flightNumber"]} (group ₺{offer["groupTotal"]}) ===')
    s, r = order(offer, [adult, child, infant])
    if s == 409 and err(r) == 'FARE_CHANGED':
        print('  fare changed: re-pricing and retrying once')
        rs, rr, _ = call('GET', f'/api/flight-offers/{offer["offerId"]}?adults=1&childAges=8&infantAges=1')
        offer = data(rr) if rs == 200 and data(rr) else offer
        s, r = order(offer, [adult, child, infant])
    check('family order 201', s == 201, (s, err(r), str(r)[:300]))
    if s == 201:
        placed = data(r)
        car.order_ids.append(placed['id'])
        iid = data(call('POST', f'/api/payments/orders/{placed["id"]}/intent', None, cust)[1])['id']
        s, r, _ = call('POST', f'/api/payments/intents/{iid}/confirm', {'paymentToken': 'TEST_OK'}, cust)
        check('payment 200', s == 200, (s, err(r)))
        paid = data(call('GET', f'/api/orders/{placed["id"]}', token=cust)[1])
        check('order CONFIRMED', paid['status'] == 'CONFIRMED', paid['status'])
        item = paid['items'][0]
        check('one item, subtotal = group fare', len(paid['items']) == 1 and abs(
            float(item.get('subtotal') or 0) - float(offer['groupTotal'])) < 0.05, (item.get('subtotal'), offer['groupTotal']))
        item = section('family ticket', ticket_checks, cust, paid) or item
        flight = item.get('flight') or {}
        print(f'  ticket numbers: {len(flight.get("ticketNumbers") or [])}')
        # Duffel decides the documents: in test mode a family order came back with one e-ticket for everyone (14.12)
        check('e-ticket number present', len(flight.get('ticketNumbers') or []) >= 1, flight.get('ticketNumbers'))
        pax = flight.get('passengers') or []
        check('order shows the child and the infant with their type', [p.get('type') for p in pax][1:] == ['CHILD', 'INFANT'], pax)
        hold = psql('flight_seat_inventory_db', "SELECT status||'|'||coalesce(passengers_json,'') FROM supplier_holds "
                    "WHERE passengers_json LIKE '%INFANT%' ORDER BY created_at DESC LIMIT 1")
        check('hold CONFIRMED, infant on the adult (infantOf 0)', hold.startswith('CONFIRMED|') and '"infantOf":0' in hold.replace(' ', ''), hold[:300])
        fees = [float(i.get('serviceFeeAmount') or 0) for i in paid['items']]
        print(f'  service fee on the item: {fees}')

    print('\n=== INTERNAL family: 1 adult, child 8, infant 1 (package FLIGHT item) ===')
    sys.path.insert(0, str(HERE))
    from passenger_identity import flight_identity  # valid generated TCKN (SHGM: infants have one too)
    s1, solo, _ = search_party('IST', 'AYT', date, 1)
    s2, fam, r = search_party('IST', 'AYT', date, 1, (8,), (1,))
    fam_int = [o for o in fam if not o['offerId'].startswith('DFL.')]
    check('INTERNAL family offers', s2 == 200 and fam_int, (s2, err(r)))
    if not fam_int:
        return
    o = fam_int[0]
    fare = next((float(x['totalAmount']) for x in solo if x.get('flightNumber') == o.get('flightNumber')
                 and not x['offerId'].startswith('DFL.')), None)
    child_fare = o.get('childFare')
    check('INTERNAL offer has childFare (D124)', child_fare is not None, o.get('childFare'))
    expected = float(o['totalAmount']) + float(child_fare or 0)
    check('INTERNAL group = adult fare + childFare (infant free)', fare is not None and child_fare is not None
          and abs(float(o['groupTotal']) - expected) < 0.005, (o.get('groupTotal'), fare, child_fare))
    who = [{'firstName': 'Ayşe', 'lastName': 'Kaya', 'type': 'ADULT', 'gender': 'FEMALE'},
           {'firstName': 'Can', 'lastName': 'Kaya', 'type': 'CHILD', 'gender': 'MALE', 'birthDate': born_aged(date, 8)},
           {'firstName': 'Ece', 'lastName': 'Kaya', 'type': 'INFANT', 'gender': 'FEMALE', 'birthDate': born_aged(date, 1), 'infantOf': 0}]
    body = {'items': [{'vertical': 'FLIGHT', 'offerId': o['offerId'],
                       'flightPassengers': [{**p, **flight_identity(), 'nationality': 'TR'} for p in who]}]}
    s, r, _ = call('POST', '/api/orders/package', body, cust)
    check('INTERNAL family order 201', s == 201, (s, err(r), str(r)[:300]))
    if s != 201:
        return
    placed = data(r)
    car.order_ids.append(placed['id'])
    iid = data(call('POST', f'/api/payments/orders/{placed["id"]}/intent', None, cust)[1])['id']
    s, r, _ = call('POST', f'/api/payments/intents/{iid}/confirm', {'paymentToken': 'TEST_OK'}, cust)
    check('payment 200', s == 200, (s, err(r)))
    paid = data(call('GET', f'/api/orders/{placed["id"]}', token=cust)[1])
    check('order CONFIRMED', paid['status'] == 'CONFIRMED', paid['status'])
    items = paid['items']
    check('two seated items (adult, child), the infant on the adult', len(items) == 2 and any(
        any(p.get('type') == 'INFANT' for p in ((i.get('flight') or {}).get('passengers') or [])) for i in items),
        [(i.get('description'), (i.get('flight') or {}).get('passengers')) for i in items])
    check('items total = adult fare + childFare', abs(sum(float(i.get('subtotal') or 0) for i in items) - expected) < 0.05,
          [i.get('subtotal') for i in items])
    print(f'  service fees: {[i.get("serviceFeeAmount") for i in items]}')


def adapter_on():
    admin, cust, before = prepare()

    print('\n=== search ===')
    s, intl, h = search('IST', 'LHR', day(21))
    duffel_intl = [o for o in intl if o['offerId'].startswith('DFL.')]
    check('IST-LHR has Duffel offers', s == 200 and duffel_intl, (s, len(intl)))
    s, dom, _ = search('IST', 'AYT', day(21))
    duffel_dom = [o for o in dom if o['offerId'].startswith('DFL.') and o.get('international') is False]
    check('IST-AYT has domestic Duffel offers', s == 200 and duffel_dom, (s, len(dom)))
    o = duffel_intl[0] if duffel_intl else None
    if o:
        check('TRY price and FX fields', o['currency'] == 'TRY' and o.get('supplierCurrency') and o.get('fxRate') and o.get('fxDate'), o)
    check('every Duffel offer is testMode', all(x.get('testMode') is True for x in duffel_intl + duffel_dom),
          [(x.get('airlineIata'), x.get('testMode')) for x in duffel_intl + duffel_dom if x.get('testMode') is not True])
    check('testAirline only for ZZ', all(bool(x.get('testAirline')) == (x.get('airlineIata') == 'ZZ')
                                         for x in duffel_intl + duffel_dom),
          [(x.get('airlineIata'), x.get('testAirline')) for x in duffel_intl + duffel_dom])
    def reprice():
        s, r, _ = call('GET', f'/api/flight-offers/{o["offerId"]}')
        check('offer re-price 200 or 409 FARE_CHANGED', s == 200 or (s == 409 and err(r) == 'FARE_CHANGED'), (s, err(r)))
        tampered = o['offerId'][:-3] + ('AAA' if not o['offerId'].endswith('AAA') else 'BBB')
        s, r, _ = call('GET', f'/api/flight-offers/{tampered}')
        check('tampered offer 422 INVALID_OFFER', s == 422 and err(r) == 'INVALID_OFFER', (s, err(r)))

    check('no seat count invented', all(x.get('availableSeats') is None for x in duffel_intl + duffel_dom),
          [x.get('availableSeats') for x in duffel_intl + duffel_dom])

    print('\n=== re-price ===')
    if o:
        section('re-price', reprice)

    print('\n=== ticketed order (Duffel Airways ZZ: PC sandbox payments answer 500) ===')
    zz = next((x for x in duffel_intl + duffel_dom if x.get('airlineIata') == 'ZZ'), None)
    check('a Duffel Airways (ZZ) offer exists', zz is not None, [x.get('airlineIata') for x in duffel_intl + duffel_dom])
    paid = section('ZZ order', buy, cust, zz, [x for x in duffel_intl + duffel_dom if x.get('airlineIata') == 'ZZ']) if zz else None
    if paid:
        item = paid['items'][0]
        check('order CONFIRMED', paid['status'] == 'CONFIRMED', paid['status'])
        item = section('ZZ ticket', ticket_checks, cust, paid) or item
        if item.get('international'):
            section('international tax', lambda: check('international item without tax lines, with note',
                    not item.get('taxLines') and (item.get('taxNote') or '').startswith('Uluslararası taşımacılık'), item))
        section('escrow and ledger', escrow_and_ledger, admin, item, before)
        print('\n=== cancel quote, stale quote, confirm ===')
        section('cancel', cancel_checks, cust, paid, item)

    print('\n=== domestic hold (tax only, released unpaid) ===')
    dom = next((x for x in duffel_dom if x.get('airlineIata') != 'ZZ'), duffel_dom[0] if duffel_dom else None)
    if dom:
        held = section('domestic hold', buy, cust, dom, duffel_dom, False)
        if held:
            item = held['items'][0]
            kdv = [t for t in (item.get('taxLines') or []) if t.get('type') == 'KDV']
            check('domestic DUFFEL item has KDV 20 %', kdv and float(kdv[0].get('rate') or 0) in (20, 0.2), item.get('taxLines'))
            check('domestic item has no tax note', not item.get('taxNote'), item.get('taxNote'))
            s, r, _ = call('POST', f'/api/orders/{held["id"]}/cancel', None, cust)
            check('unpaid domestic hold released', s == 200 and (data(r) or {}).get('status') == 'CANCELLED', (s, err(r)))


def ticket_checks(cust, paid):
    """PNR/e-ticket; a PENDING ticket is awaited up to 3 minutes for TICKETED and the 'Biletiniz kesildi' mail."""
    item = paid['items'][0]
    pending = item.get('ticketingStatus') == 'PENDING'
    if pending:
        print(f'  ticket PENDING for item {item["id"]}: waiting up to 3 min')
        deadline = time.time() + 180
        while time.time() < deadline and item.get('ticketingStatus') == 'PENDING':
            time.sleep(10)
            item = data(call('GET', f'/api/orders/{paid["id"]}', token=cust)[1])['items'][0]
        check('ticketingStatus TICKETED', item.get('ticketingStatus') == 'TICKETED', item.get('ticketingStatus'))
    flight = item.get('flight') or {}
    check('PNR and e-ticket', flight.get('pnr') and flight.get('ticketNumbers'), flight)
    if pending:
        mail = ''
        deadline = time.time() + 60
        while time.time() < deadline and not mail:
            mail = psql('notification_db', f"SELECT subject FROM notifications WHERE booking_id='{paid['id']}' "
                                           f"AND type='EMAIL' AND subject = 'Biletiniz kesildi' LIMIT 1")
            if not mail:
                time.sleep(5)
        check("'Biletiniz kesildi' e-mail written", mail == 'Biletiniz kesildi', mail)
    return item


def escrow_and_ledger(admin, item, before):
    settled = psql('payment_db', f"SELECT status||':'||coalesce(settlement_reason,'') FROM escrow_items WHERE order_item_id='{item['id']}'")
    check('escrow settled in one step', settled == 'RELEASED:TICKETING', settled)
    after = float((next((a for a in data(call('GET', '/api/admin/supplier-accounts', token=admin)[1]) or []
                         if a.get('supplier') == 'DUFFEL'), {}) or {}).get('balance') or 0)
    check('supplier ledger debited', after < before, (before, after))


def cancel_checks(cust, paid, item):
    base = f'/api/orders/{paid["id"]}/items/{item["id"]}'
    s, r, _ = call('GET', base + '/cancel-quote', token=cust)
    if s == 409 and err(r) == 'CANCEL_NOT_AVAILABLE':
        check('cancel not available is explained', 'Destek' in str(r), r)
        return
    q1 = data(r) or {}
    check('quote 200', s == 200 and q1.get('quoteId'), (s, err(r)))
    s, r, _ = call('GET', base + '/cancel-quote', token=cust)
    q2 = data(r) or {}
    s, r, _ = call('POST', base + '/cancel', {'quoteId': q1.get('quoteId')}, cust)
    check('stale quote 409 REFUND_QUOTE_EXPIRED', s == 409 and err(r) == 'REFUND_QUOTE_EXPIRED', (s, err(r)))
    s, r, _ = call('POST', base + '/cancel', {'quoteId': q2.get('quoteId')}, cust)
    check('confirm newest quote 200', s == 200, (s, err(r)))
    after = data(call('GET', f'/api/orders/{paid["id"]}', token=cust)[1])['items'][0]
    check('refund = quoted TRY, fee kept', after.get('cancelOutcome') == 'REFUND'
          and float(after.get('refundAmount') or 0) == float(q2.get('refundTry') or 0), after)


def main():
    if '--adapter-off' in sys.argv:
        adapter_off()
    elif '--seats' in sys.argv:
        seats_on()
    elif '--group' in sys.argv:
        group_on()
    elif '--family' in sys.argv:
        family_on()
    else:
        adapter_on()
    passed = sum(1 for _, ok in results if ok)
    print(f'\nRESULT {passed}/{len(results)}')
    sys.exit(0 if passed == len(results) else 1)


if __name__ == '__main__':
    main()
