#!/usr/bin/env python3
"""Live acceptance of DUFFEL-ADAPTER-CONTRACT.md section 8 (the architect runs it once DUFFEL_ACCESS_TOKEN is in .env).

Duffel test mode only ("duffel_test_" token; every Duffel offer testMode=true, testAirline only for Duffel Airways "ZZ"). The token is read by the services from .env and never
read, printed or logged here. Prints PASS/FAIL lines and "RESULT n/m"; deletes nothing it did not create.

  python3 scripts/test-duffel.py                 # adapter on: search, re-price, hold, pay, PNR, tax, cancel quote/confirm
  python3 scripts/test-duffel.py --adapter-off   # stack started with a blank token: INTERNAL offers only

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


def place(cust, offer):
    s, r, _ = call('POST', '/api/orders/flight', {'offerId': offer['offerId'], **passenger(offer)}, cust)
    return s, r


def buy(cust, offer, fallbacks=(), pay=True):
    """409 FARE_CHANGED: re-price the offer and retry once; changed again -> a ZZ (Duffel Airways) offer."""
    s, r = place(cust, offer)
    if s == 409 and err(r) == 'FARE_CHANGED':
        print(f'  fare changed on {offer["flightNumber"]}: re-pricing and retrying once')
        rs, rr, _ = call('GET', f'/api/flight-offers/{offer["offerId"]}')
        offer = data(rr) if rs == 200 and data(rr) else offer
        s, r = place(cust, offer)
    if s == 409 and err(r) == 'FARE_CHANGED':
        zz = next((o for o in fallbacks if o.get('airlineIata') == 'ZZ' and o['offerId'] != offer['offerId']), None)
        if zz:
            print(f'  fare changed again: trying Duffel Airways {zz["flightNumber"]}')
            offer = zz
            s, r = place(cust, offer)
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


def adapter_on():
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
    before = float((next((a for a in data(call('GET', '/api/admin/supplier-accounts', token=admin)[1]) or []
                         if a.get('supplier') == 'DUFFEL'), {}) or {}).get('balance') or 0)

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
    else:
        adapter_on()
    passed = sum(1 for _, ok in results if ok)
    print(f'\nRESULT {passed}/{len(results)}')
    sys.exit(0 if passed == len(results) else 1)


if __name__ == '__main__':
    main()
