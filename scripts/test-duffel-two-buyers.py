#!/usr/bin/env python3
"""i2-4 live try (hog 01.01): two buyers of one Duffel search, Duffel test mode only.

  A: buyer 1 and buyer 2 open different offers of one shared search; 1 pays, then 2 orders and pays.
  B: 2 already holds (unpaid) an old shared offer when 1 pays; then 2 pays.
  C: a family of four (2 adults, child 8, infant 1) orders and pays.
  D: a dead offer: the /again answer and the order refusal after the request was booked.
Accounts are throw-away @walkthrough.dev. Every paid item is cancelled through the quote; supplier order refs and the
DUFFEL ledger rows of each order are printed. Prints PASS/FAIL and RESULT n/m.
"""
import importlib.util
import pathlib
import secrets
import sys
import time
import uuid

HERE = pathlib.Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('duffel', HERE / 'test-duffel.py')
d = importlib.util.module_from_spec(spec)
spec.loader.exec_module(d)
car, call, data, err, psql, check, day = d.car, d.call, d.data, d.err, d.psql, d.check, d.day
paid_orders = []


def account():
    sfx = uuid.uuid4().hex[:10]
    email, pw = f'ox-two-{sfx}@walkthrough.dev', 'Two1' + secrets.token_urlsafe(16)
    car.register(email, pw)
    psql('auth_db', f"UPDATE users SET email_verified = true WHERE email = '{email}'")
    return email, pw


def pay(cust, order):
    s, r, _ = call('POST', f'/api/payments/orders/{order["id"]}/intent', None, cust)
    if s not in (200, 201):
        return s, r, None
    s, r, _ = call('POST', f'/api/payments/intents/{data(r)["id"]}/confirm', {'paymentToken': 'TEST_OK'}, cust)
    return s, r, data(call('GET', f'/api/orders/{order["id"]}', token=cust)[1])


def place(cust, offer):
    s, r = d.place(cust, offer)
    if s == 409 and err(r) == 'FARE_CHANGED':
        # the customer sees the new price and says yes: the detail gives the re-priced offer
        rs, rr, _ = call('GET', f'/api/flight-offers/{offer["offerId"]}', token=cust)
        print(f'  FARE_CHANGED: detail {rs} {err(rr)}')
        if rs == 200 and data(rr):
            s, r = d.place(cust, data(rr))
    if s >= 400:
        print(f'  order {s}: {str(r)[:400]}')
    if s == 201:
        car.order_ids.append(data(r)['id'])
    return s, r


def report(cust, order, label):
    o = data(call('GET', f'/api/orders/{order["id"]}', token=cust)[1]) or {}
    for it in o.get('items') or []:
        ref = psql('package_booking_db', f"SELECT coalesce(supplier_order_ref,'-') FROM order_items WHERE id='{it['id']}'")
        led = psql('payment_db', "SELECT string_agg(entry_type||' '||amount||' '||currency, ', ' ORDER BY created_at) FROM supplier_ledger "
                   f"WHERE order_id='{o['id']}'")
        ref = psql('flight_seat_inventory_db', "SELECT coalesce(duffel_order_id,'-')||' '||status||' pnr '||coalesce(pnr,'-') FROM supplier_holds "
                   f"WHERE order_correlation_id='{o['id']}'") or ref
        f = it.get('flight') or {}
        print(f'  [{label}] {o.get("status")} item {it.get("status")} {f.get("flightNumber")} ref={ref} ledger={led}'
              f' dep={f.get("departureAt")} local={f.get("departureLocal")}')


def cancel(cust, order):
    o = data(call('GET', f'/api/orders/{order["id"]}', token=cust)[1]) or {}
    for it in o.get('items') or []:
        base = f'/api/orders/{o["id"]}/items/{it["id"]}'
        s, r, _ = call('GET', base + '/cancel-quote', token=cust)
        if s != 200:
            print(f'  cancel quote {s} {err(r)}')
            continue
        s, r, _ = call('POST', base + '/cancel', {'quoteId': data(r).get('quoteId')}, cust)
        check(f'cancel {it.get("id")[:8]} 200', s == 200, (s, err(r)))


def zz_offers(date, adults=1, q=''):
    s, r, _ = call('GET', f'/api/flight-offers?from=IST&to=LHR&date={date}&adults={adults}{q}')
    offers = (r or {}).get('data') or [] if isinstance(r, dict) else []
    dfl = [o for o in offers if o['offerId'].startswith('DFL.')]
    # Duffel Airways (ZZ) first: it tickets in test mode; other test airlines fill up to two offers
    return sorted(dfl, key=lambda o: (o.get('airlineIata') != 'ZZ', float(o.get('totalAmount') or 0)))


def main():
    admin = car.login(car.env_value('WAYLO_BOOTSTRAP_ADMIN_EMAIL'), car.env_value('WAYLO_BOOTSTRAP_ADMIN_PASSWORD'))
    (e1, p1), (e2, p2) = account(), account()
    time.sleep(13)
    c1, c2 = car.login(e1, p1), car.login(e2, p2)
    before = d.duffel_balance(admin)

    print('\n=== A: one search, two offers, 1 pays then 2 ===')
    offers = zz_offers(day(30))
    check('shared search has two ZZ offers', len(offers) >= 2, len(offers))
    if len(offers) < 2:
        return
    a, b = offers[0], offers[1]
    s, r = place(c1, a)
    check('buyer 1 order 201', s == 201, (s, err(r)))
    if s == 201:
        s, r, o = pay(c1, data(r))
        check('buyer 1 paid CONFIRMED', o and o['status'] == 'CONFIRMED', (s, err(r), o and o['status']))
        paid_orders.append((c1, data(r) if not o else o, 'A1'))
    s, r, _ = call('GET', f'/api/flight-offers/{b["offerId"]}/again', token=c2)
    print(f'  /again for buyer 2: {s} {err(r) or (data(r) or {}).get("state")}')
    s, r = place(c2, b)
    if s == 409:
        print(f'  buyer 2 order {s} {err(r)}: re-finding through /again')
        rs, rr, _ = call('GET', f'/api/flight-offers/{b["offerId"]}/again', token=c2)
        print(f'  /again: {rs} kind={(data(rr) or {}).get("kind")}')
        nb = (data(rr) or {}).get('offer') or data(rr)
        if rs == 200 and nb and nb.get('offerId'):
            s, r = place(c2, nb)
    check('buyer 2 order 201 after buyer 1 paid', s == 201, (s, err(r)))
    if s == 201:
        s, r, o = pay(c2, data(r))
        check('buyer 2 paid CONFIRMED', o and o['status'] == 'CONFIRMED', (s, err(r), o and o['status']))
        paid_orders.append((c2, o or data(r), 'A2'))

    print('\n=== B: 2 holds an old shared offer while 1 pays ===')
    offers = zz_offers(day(31))
    if len(offers) >= 2:
        # buyer 2 stands at the hold first (unpaid), then buyer 1 holds another offer of the same request and pays
        s2, r2 = place(c2, offers[1])
        check('buyer 2 holds first 201', s2 == 201, (s2, err(r2)))
        s1, r1 = place(c1, offers[0])
        if s1 == 409:
            rs, rr, _ = call('GET', f'/api/flight-offers/{offers[0]["offerId"]}/again', token=c1)
            print(f'  buyer 1 after 2 holds: 409 {err(r1)}, /again {rs} kind={(data(rr) or {}).get("kind")}')
            nb = (data(rr) or {}).get('offer')
            if nb:
                s1, r1 = place(c1, nb)
        check('buyer 1 holds 201', s1 == 201, (s1, err(r1)))
        if s1 == 201:
            _, _, o = pay(c1, data(r1))
            check('buyer 1 paid CONFIRMED', o and o['status'] == 'CONFIRMED', o and o['status'])
            paid_orders.append((c1, o or data(r1), 'B1'))
        if s2 == 201:
            s, r, o = pay(c2, data(r2))
            print(f'  buyer 2 pays the old hold after 1 paid: {s} {err(r)} status={o and o["status"]}')
            check('buyer 2 old hold ends CONFIRMED', o and o['status'] == 'CONFIRMED', (s, err(r), o and o['status']))
            paid_orders.append((c2, o or data(r2), 'B2'))

    print('\n=== C: family of four with an infant ===')
    date = day(32)
    fam = zz_offers(date, 2, '&childAges=8&infantAges=1')
    check('family offers', fam, len(fam))
    if fam:
        o = fam[0]
        pax = [d.person(o, 'Çağlar', 'Öztürk', 'MALE', '1985-03-04', lead=True),
               d.person(o, 'Gamze', 'Öztürk', 'FEMALE', '1987-06-05'),
               d.person(o, 'Deniz', 'Öztürk', 'FEMALE', d.born_aged(date, 8)),
               d.person(o, 'Ege', 'Öztürk', 'MALE', d.born_aged(date, 1))]
        for p, t in zip(pax, ('ADULT', 'ADULT', 'CHILD', 'INFANT')):
            p['type'] = t
        pax[3]['infantOf'] = 0
        body = {'offerId': o['offerId'], 'passengerFirstName': 'Çağlar', 'passengerLastName': 'Öztürk', 'passengers': pax}
        s, r, _ = call('POST', '/api/orders/flight', body, c1)
        check('family order 201', s == 201, (s, err(r), str(r)[:300]))
        if s == 201:
            car.order_ids.append(data(r)['id'])
            s, r, po = pay(c1, data(r))
            check('family paid CONFIRMED', po and po['status'] == 'CONFIRMED', (s, err(r)))
            paid_orders.append((c1, po or data(r), 'C'))

    print('\n=== D: dead offer ===')
    s, r, _ = call('GET', f'/api/flight-offers/{a["offerId"]}', token=c2)
    print(f'  detail of the bought offer: {s} {err(r)}')
    s, r = place(c2, a)
    print(f'  ordering the bought offer: {s} {err(r)} {str((r or {}).get("message") if isinstance(r, dict) else r)[:200]}')
    s, r, _ = call('GET', f'/api/flight-offers/{a["offerId"]}/again', token=c2)
    print(f'  /again of the bought offer: {s} {str(r)[:300]}')
    if s == 201:
        car.order_ids.append(data(r)['id'])

    print('\n=== supplier orders and ledger ===')
    for cust, o, label in paid_orders:
        report(cust, o, label)
    print('\n=== cancel ===')
    for cust, o, label in paid_orders:
        cancel(cust, o)
        report(cust, o, label + ' after')
    print(f'  DUFFEL balance {before} -> {d.duffel_balance(admin)}')
    print(f'  accounts: {e1} {e2}')


if __name__ == '__main__':
    main()
    passed = sum(1 for _, ok in d.results if ok)
    print(f'\nRESULT {passed}/{len(d.results)}')
