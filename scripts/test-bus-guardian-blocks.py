#!/usr/bin/env python3
"""Live acceptance of DECISIONS-3112-CONTRACT.md section 3 (bus): birth date and guardian (3.1), seats the company
sold itself with the shared lock (3.2), the partner seat plan and the manifest (3.3). CANLI-KONTROL-51 rows 3.1 to 3.6.

Own fixture (bus company, 3 terminals, 2+2 bus, 3-stop trip 10 days ahead, customer), removed at the end.
Needs bus-service with BUS_SALES_ENABLED=true. Exit code 0 only when every check passed.
Money rule after every paid step: collected = refunded + held + released (money_check, admin money view).

  python3 scripts/test-bus-guardian-blocks.py
"""
import concurrent.futures
import datetime
import importlib.util
import pathlib
import secrets
import sys
import time
import uuid

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import demo_tax  # noqa: E402
import money_check  # noqa: E402
import split_helper  # noqa: E402
import org_cleanup  # noqa: E402
import keep_helper  # noqa: E402
import test_plate  # noqa: E402

_spec = importlib.util.spec_from_file_location('bus_base', HERE / 'test-bus.py')
tb = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(tb)  # helpers only: call, check, psql, login, hold, tckn, multipart, cleanup lists
call, check, psql, data, err, tckn = tb.call, tb.check, tb.psql, tb.data, tb.err, tb.tckn

ADULT = '1985-03-10'
ROUNDS = 10


def years_before(day, years, plus_days=0):
    """The date `years` before `day` (29 Feb -> 28 Feb), shifted by plus_days."""
    try:
        d = day.replace(year=day.year - years)
    except ValueError:
        d = day.replace(year=day.year - years, day=28)
    return str(d + datetime.timedelta(days=plus_days))


def person(seat, name, birth, gender='MALE', **extra):
    return dict({'seatNo': seat, 'name': name, 'gender': gender, 'identityType': 'TCKN', 'identityNumber': tckn(seat + 5000),
                 'birthDate': birth}, **extra)


def money(admin, order_id, label):
    ok, line = money_check.order(admin, order_id)
    check(f'money rule after {label}', ok, line)
    if ok:
        print('     ' + line)


def register(prefix):
    email = f'{prefix}-{uuid.uuid4().hex[:10]}@example.test'
    pw = 'Bg1' + secrets.token_urlsafe(16)
    tb.emails.append(email)
    if call('POST', '/api/auth/register', {'firstName': 'Otobus', 'lastName': 'Veli', 'email': email, 'password': pw})[0] not in (200, 201):
        sys.exit(f'register {prefix} failed')
    psql('auth_db', f"UPDATE users SET email_verified = true WHERE email = '{email}'")
    return email, pw


def fixture():
    """Sellable bus company with one 3-stop trip; returns a dict of everything the steps need."""
    admin = tb.login(tb.env_value('WAYLO_BOOTSTRAP_ADMIN_EMAIL'), tb.env_value('WAYLO_BOOTSTRAP_ADMIN_PASSWORD'))
    pe, pp = register('bgb-partner')
    ce, cp = register('bgb-cust')
    time.sleep(13)
    partner, cust = tb.login(pe, pp), tb.login(ce, cp)
    agent = data(call('GET', '/api/admin/bus-agent-profile', token=admin)) or {}
    if not agent.get('complete'):
        call('PUT', '/api/admin/bus-agent-profile', tb.DEMO_AGENT, admin)
    check('sales status open (BUS_SALES_ENABLED=true)', (data(call('GET', '/api/bus-sales-status')) or {}).get('enabled') is True)
    s, b = call('POST', '/api/organizations', {'name': 'Veli Turizm ' + uuid.uuid4().hex[:5], 'businessType': 'BUS', 'legalType': 'COMPANY'}, partner)
    if s not in (200, 201):
        sys.exit(f'bus org failed ({s})')
    oid = b['data']['id']
    tb.created_orgs.append(oid)
    call('POST', f'/api/admin/organizations/{oid}/approve', token=admin)
    s, b = call('POST', '/api/organizations', {'name': 'Baska Turizm ' + uuid.uuid4().hex[:5], 'businessType': 'BUS', 'legalType': 'COMPANY'}, partner)
    other = b['data']['id'] if s in (200, 201) else None
    if other:
        tb.created_orgs.append(other)
        call('POST', f'/api/admin/organizations/{other}/approve', token=admin)
    P = f'/api/bus-partner/organizations/{oid}'
    tag = uuid.uuid4().hex[:6]
    ca, cb, cc = 'GA' + tag, 'GB' + tag, 'GC' + tag
    tb.cities.extend([ca, cb, cc])
    term = {}
    for c in (ca, cb, cc):
        s, b = call('POST', '/api/admin/bus-terminals', {'city': c, 'name': c + ' Otogar'}, admin)
        term[c] = b['data']['id'] if s == 201 else None
    s, b = call('POST', P + '/buses', {'plateNumber': test_plate.random_plate('06'), 'brand': 'Mercedes',
                                       'model': 'Travego', 'year': 2024, 'layout': 'TWO_PLUS_TWO', 'rowCount': 10}, partner)
    if s != 201:
        sys.exit(f'bus failed ({s} {b})')
    bus = b['data']['id']
    day = datetime.date.today() + datetime.timedelta(days=10)
    t = lambda h, m=0, d=0: f'{day + datetime.timedelta(days=d)}T{h:02d}:{m:02d}:00'
    s, b = call('POST', P + '/trips', {'busId': bus, 'code': 'G' + tag, 'currency': 'TRY',
                                      'stops': [{'terminalId': term[ca], 'arrivalAt': t(20), 'departureAt': t(20)},
                                                {'terminalId': term[cb], 'arrivalAt': t(23), 'departureAt': t(23, 15)},
                                                {'terminalId': term[cc], 'arrivalAt': t(3, 0, 1), 'departureAt': t(3, 0, 1)}],
                                      'fares': [{'fromSeq': 0, 'toSeq': 2, 'price': 600}, {'fromSeq': 0, 'toSeq': 1, 'price': 350},
                                                {'fromSeq': 1, 'toSeq': 2, 'price': 300}]}, partner)
    if s != 201:
        sys.exit(f'trip failed ({s} {b})')
    trip = b['data']['id']
    far = str(datetime.date.today() + datetime.timedelta(days=400))

    def upload(dtype, number, valid, bus_id=None, auth_type=None):
        body, ctype = tb.multipart({'type': dtype, 'documentNumber': number, 'validUntil': valid, 'busId': bus_id,
                                    'authorizationType': auth_type}, 'belge.pdf', tb.PDF)
        return call('POST', P + '/documents', token=partner, raw=body, headers={'Content-Type': ctype})
    for ty, n, v, bid, at in [('TRANSPORT_AUTHORIZATION', 'D1-VB-1', far, None, 'D1'), ('TAX_CERTIFICATE', demo_tax.demo_vkn('bgb-1'), None, None, None),
                              ('AGENCY_CONTRACT', 'AC-VB', None, None, None), ('VEHICLE_REGISTRATION', 'RU-VB', far, bus, None),
                              ('VEHICLE_CARD', 'TK-VB', far, bus, None), ('TRAFFIC_INSURANCE', 'TR-VB', far, bus, None),
                              ('SEAT_ACCIDENT_INSURANCE', 'KF-VB', far, bus, None)]:
        s, b = upload(ty, n, v, bid, at)
        if s == 201:
            call('POST', f"/api/admin/bus-documents/{b['data']['id']}/approve", token=admin)
    call('POST', '/api/admin/commission-rates', {'vertical': 'BUS', 'supplierOrganizationId': oid, 'rate': 0.08}, admin)
    q = f'/api/bus-trips?fromCity={ca}&toCity={cc}&date={day}'
    offers = data(call('GET', q)) or []
    check('fixture trip on sale with 40 seats', len(offers) == 1 and offers[0]['availableSeats'] == 40, offers)
    return {'admin': admin, 'partner': partner, 'cust': cust, 'oid': oid, 'other': other, 'P': P, 'trip': trip, 'day': day,
            'q': q, 'partner_id': tb.jwt_sub(partner), 'accounts': {'partner': (pe, pp), 'customer': (ce, cp)}}


def order(f, passengers, frm=0, to=2):
    body = dict({'tripId': f['trip'], 'fromSeq': frm, 'toSeq': to, 'passengers': passengers}, **tb.CONTACT)
    s, r = call('POST', '/api/orders/bus', body, f['cust'])
    o = data((s, r)) or {}
    if o.get('id'):
        tb.order_ids.append(o['id'])
    return s, r, o


def pay(f, order_id):
    s, r = call('POST', f'/api/payments/orders/{order_id}/intent', None, f['cust'])
    i = data((s, r)) or {}
    s, r = call('POST', f"/api/payments/intents/{i.get('id')}/confirm", {'paymentToken': 'TEST_OK'}, f['cust'])
    return s == 200 and (data((s, r)) or {}).get('status') == 'AUTHORIZED'


def seat_free(f, seat, frm=0, to=2):
    sm = data(call('GET', f"/api/bus-trips/{f['trip']}/seats?fromSeq={frm}&toSeq={to}")) or {}
    return next((x['available'] for x in sm.get('seats', []) if x['seatNo'] == seat), None)


def available(f):
    offers = data(call('GET', f['q'])) or []
    return offers[0]['availableSeats'] if offers else None


def guardian_part(f):
    print('\n=== 3.1 birth date and guardian (age on the departure day, Europe/Istanbul) ===')
    day = f['day']
    sixteen = years_before(day, 16)
    s, r, _ = order(f, [person(1, 'Ali Yalniz', sixteen)])
    check('3.1 a 16 year old alone is refused with GUARDIAN_REQUIRED', s == 422 and err((s, r)) == 'GUARDIAN_REQUIRED', (s, r))
    check('3.1 the refusal names the passenger', 'Passenger 1' in str((r or {}).get('message', '')), (r or {}).get('message'))
    s, r, _ = order(f, [dict(person(1, 'Dogumsuz Yolcu', ADULT), birthDate=None)])
    check('missing birth date is INVALID_BIRTH_DATE', s == 422 and err((s, r)) == 'INVALID_BIRTH_DATE', (s, r))
    s, r, _ = order(f, [person(1, 'Gelecek Yolcu', str(day + datetime.timedelta(days=1)))])
    check('birth date after the departure day is INVALID_BIRTH_DATE', s == 422 and err((s, r)) == 'INVALID_BIRTH_DATE', (s, r))
    s, r, _ = order(f, [person(1, 'Eksik Veli', sixteen, guardianName='Ayse Veli')])
    check('guardian without phone is GUARDIAN_REQUIRED', s == 422 and err((s, r)) == 'GUARDIAN_REQUIRED', (s, r))

    s, r, o1 = order(f, [person(1, 'Can Genc', sixteen, guardianName='Ayse Genc', guardianPhone='0532 111 22 33')])
    check('3.2 the same 16 year old with guardian name and phone gets a ticket', s == 201, (s, r))
    paid1 = bool(o1.get('id')) and pay(f, o1['id'])
    check('order with the minor paid', paid1)
    if paid1:
        money(f['admin'], o1['id'], 'the minor ticket')
    mine = data(call('GET', '/api/bus-bookings/me', token=f['cust'])) or []
    book = next((b for b in mine if any(t['seatNo'] == 1 for t in b.get('tickets', []))), {})
    tk = next((t for t in book.get('tickets', []) if t['seatNo'] == 1), {})
    check('customer ticket carries the guardian name for the e-ticket', tk.get('guardianName') == 'Ayse Genc', tk)
    check('customer ticket has no birth date and no guardian phone (personal data)',
          'birthDate' not in tk and 'guardianPhone' not in tk, sorted(tk))
    if book:
        et = data(call('GET', f"/api/bus-bookings/{book['id']}/e-ticket", token=f['cust'])) or {}
        et_t = next((t for t in (et.get('booking') or {}).get('tickets', []) if t['seatNo'] == 1), {})
        check('e-ticket of the minor names the guardian', et_t.get('guardianName') == 'Ayse Genc', et_t)

    adult = person(3, 'Mehmet Baba', ADULT)
    child = person(4, 'Zeynep Kiz', years_before(day, 9), guardianSeatNo=3, guardianPhone='0532 444 55 66')
    s, r, o2 = order(f, [adult, child])
    check('3.3 adult chosen as guardian of the child, only the phone given', s == 201, (s, r))
    paid2 = bool(o2.get('id')) and pay(f, o2['id'])
    check('family order paid', paid2)
    if paid2:
        money(f['admin'], o2['id'], 'the family ticket')
    s, r, _ = order(f, [person(7, 'Sinirda Genc', years_before(day, 18, 1))])
    check('one day before the 18th birthday on the departure day still needs a guardian',
          s == 422 and err((s, r)) == 'GUARDIAN_REQUIRED', (s, r))
    s, r, o3 = order(f, [person(7, 'Bugun Reşit', years_before(day, 18))])
    check('18th birthday on the departure day is an adult', s == 201, (s, r))
    if o3.get('id'):
        call('POST', f"/api/orders/{o3['id']}/cancel", None, f['cust'])  # unpaid: frees seat 7 for the block part

    man = data(call('GET', f"{f['P']}/trips/{f['trip']}/manifest", token=f['partner'])) or {}
    rows = {x['seatNo']: x for x in man.get('rows', [])}
    check('manifest: age 16 and the guardian of seat 1', (rows.get(1) or {}).get('age') == 16
          and rows[1].get('guardianName') == 'Ayse Genc' and rows[1].get('guardianPhone') == '0532 111 22 33', rows.get(1))
    check('manifest: the adult of seat 3 is the guardian of seat 4', (rows.get(4) or {}).get('guardianName') == 'Mehmet Baba'
          and rows[4].get('guardianPhone') == '0532 444 55 66' and rows[4].get('age') == 9, rows.get(4))
    check('manifest: the adult has no guardian', (rows.get(3) or {}).get('guardianName') is None and rows[3].get('age') is not None, rows.get(3))
    return [o['id'] for o in (o1, o2) if o.get('id')]


def block(f, seats, frm=0, to=2, org=None, name=None):
    P = f'/api/bus-partner/organizations/{org}' if org else f['P']
    body = {'fromSeq': frm, 'toSeq': to, 'seats': [{'seatNo': n, 'gender': g} for n, g in seats]}
    if name:
        body['name'] = name
    return call('POST', f"{P}/trips/{f['trip']}/seat-blocks", body, f['partner'])


def blocks_part(f):
    print('\n=== 3.2 / 3.3 seats sold by the company ===')
    plan = data(call('GET', f"{f['P']}/trips/{f['trip']}/seat-plan", token=f['partner'])) or {}
    states = {x['seatNo']: x['state'] for x in plan.get('seats', [])}
    check('seat plan shows Waylo tickets as WAYLO_SOLD and free seats as FREE', states.get(1) == 'WAYLO_SOLD'
          and states.get(5) == 'FREE' and len(states) == 40, {k: states.get(k) for k in (1, 3, 5)})
    before = available(f)
    s, r = block(f, [(5, None), (6, None)], name='Gise satisi')
    check('3.5 seats 5 and 6 marked as sold, no gender needed for a pair', s == 201 and len(data((s, r)) or []) == 2, (s, r))
    ids = {b['seatNo']: b['id'] for b in (data((s, r)) or [])}
    check('customer seat map shows 5 and 6 as taken', seat_free(f, 5) is False and seat_free(f, 6) is False)
    check('free seat count of the offer drops by 2', before is not None and available(f) == before - 2, (before, available(f)))
    s, r = block(f, [(9, None)])
    check('a single seat next to a free one needs the gender (SEAT_BLOCK_GENDER_REQUIRED)',
          s == 422 and err((s, r)) == 'SEAT_BLOCK_GENDER_REQUIRED', (s, r))
    s, r = block(f, [(9, 'FEMALE')])
    check('with the gender the single seat is marked', s == 201, (s, r))
    s, r = block(f, [(2, None)])
    check('next to a Waylo ticket the gender is optional', s == 201, (s, r))
    s, r = block(f, [(1, 'MALE')])
    check('a Waylo ticket cannot be marked (409 SEAT_TAKEN)', s == 409 and err((s, r)) == 'SEAT_TAKEN', (s, r))
    s, r = block(f, [(13, 'MALE'), (14, 'MALE')], 0, 1)
    check('segment 0-1 marked for 13/14', s == 201, (s, r))
    check('13 is free for the customer on the other half 1-2', seat_free(f, 13, 1, 2) is True and seat_free(f, 13, 0, 2) is False)
    s, r, o = order(f, [person(13, 'Ikinci Yari', ADULT)], 1, 2)
    check('customer buys seat 13 on 1-2 next to the block', s == 201, (s, r))
    if o.get('id'):
        call('POST', f"/api/orders/{o['id']}/cancel", None, f['cust'])
    r = block(f, [(20, 'MALE')], org=f['other'])
    check("another company cannot mark seats of this trip (404)", r[0] == 404, r)
    man = data(call('GET', f"{f['P']}/trips/{f['trip']}/manifest", token=f['partner'])) or {}
    company = sorted(x['seatNo'] for x in man.get('rows', []) if x.get('companySale'))
    check('manifest lists the company seats as Firma satışı', {5, 6, 9, 13, 14} <= set(company), company)
    # 6af57c50: a block without a passenger name or gender (seat 2) is a closed seat, listed apart and not a passenger
    check('manifest lists seat 2 (no gender) among the closed seats, not as a sale', 2 in (man.get('closedSeats') or []) and 2 not in company,
          (man.get('closedSeats'), company))
    plan = data(call('GET', f"{f['P']}/trips/{f['trip']}/seat-plan", token=f['partner'])) or {}
    states = {x['seatNo']: x['state'] for x in plan.get('seats', [])}
    check('seat plan shows them as COMPANY_SOLD', states.get(5) == 'COMPANY_SOLD' and states.get(6) == 'COMPANY_SOLD', states.get(5))
    if 5 in ids:
        r = call('DELETE', f"{f['P']}/trips/{f['trip']}/seat-blocks/{ids[5]}", token=f['partner'])
        check('3.5 take back seat 5', r[0] == 200, r)
        # on 0-2 the company holds 5, 6, 9, 2, 13 and 14 (13/14 only on 0-1, which overlaps): six seats, minus seat 5
        check('seat 5 is free again for customers, the count goes up by one', seat_free(f, 5) is True
              and available(f) == before - 6 + 1, (seat_free(f, 5), before, available(f)))
        r = call('DELETE', f"{f['P']}/trips/{f['trip']}/seat-blocks/{ids[5]}", token=f['partner'])
        check('taking back twice is harmless', r[0] == 200, r)


def race_part(f):
    print(f'\n=== 3.6 a customer hold and a company block on one seat at the same time ({ROUNDS} rounds) ===')
    wins_ok, both_lost = 0, 0
    pool = concurrent.futures.ThreadPoolExecutor(2)
    try:
        for i in range(ROUNDS):
            seat = 21 + i * 2  # 21, 23, ... odd seats, the neighbour stays free and the gender is set
            go = concurrent.futures.Future()

            def customer():
                go.result()
                return tb.hold(f['trip'], 0, 2, [person(seat, 'Yarisan Yolcu', ADULT)])[0] == 200

            def company():
                go.result()
                return block(f, [(seat, 'MALE')])[0] == 201
            a, b = pool.submit(customer), pool.submit(company)
            go.set_result(True)
            ra, rb = a.result(60), b.result(60)
            occupants = int(psql('bus_db', f"SELECT (SELECT count(*) FROM tickets WHERE trip_id='{f['trip']}' AND seat_no={seat} "
                                           f"AND status IN ('HELD','CONFIRMED')) + (SELECT count(*) FROM seat_blocks WHERE "
                                           f"trip_id='{f['trip']}' AND seat_no={seat} AND released_at IS NULL)") or -1)
            if ra + rb == 1 and occupants == 1:
                wins_ok += 1
            elif ra + rb == 0:
                both_lost += 1
    finally:
        pool.shutdown()
    check(f'exactly one wins in every round ({wins_ok}/{ROUNDS}, both lost {both_lost})', wins_ok == ROUNDS, (wins_ok, both_lost))


def split_child_part(f):
    print('\n=== 3.3 a child with its guardian in a split order (each payer pays and gets back the own share) ===')
    time.sleep(13)  # register rate limit
    fe, fp = register('bgb-friend')
    friend = tb.login(fe, fp)
    check('customer and friend are friends', split_helper.make_friends(f['cust'], friend, fe))
    adult = person(17, 'Ahmet Ortak', ADULT)
    child = person(18, 'Elif Ortak', years_before(f['day'], 8), gender='FEMALE', guardianSeatNo=17, guardianPhone='0532 777 88 99')
    s, r, o = order(f, [adult, child])
    check('adult and child in one order with the adult as guardian', s == 201, (s, r))
    if not o.get('id'):
        return None
    ok, view = split_helper.split_and_pay(f['cust'], friend, tb.jwt_sub(friend), o['id'])
    check('split between two payers, both paid', ok, view)
    st = (data(call('GET', f"/api/orders/{o['id']}", token=f['cust'])) or {}).get('status')
    check('the split order is CONFIRMED', st == 'CONFIRMED', st)
    rows = {x['seatNo']: x for x in (data(call('GET', f"{f['P']}/trips/{f['trip']}/manifest", token=f['partner'])) or {}).get('rows', [])}
    check('manifest: the adult of seat 17 is the guardian of the child in seat 18', (rows.get(18) or {}).get('guardianName') == 'Ahmet Ortak'
          and rows[18].get('guardianPhone') == '0532 777 88 99' and rows[18].get('age') == 8, rows.get(18))
    money(f['admin'], o['id'], 'the split payment')
    s, r = call('POST', f"/api/orders/{o['id']}/cancel", None, f['cust'])
    check('the split order is cancelled more than 12 h ahead', s == 200, (s, r))
    time.sleep(3)
    _s, m = money_check._get(f"/api/admin/ledger/orders/{o['id']}", f['admin'])
    pays = [(p.get('amount'), p.get('refundedAmount')) for p in ((m or {}).get('payments') or []) if p.get('status') not in ('CANCELLED', 'FAILED')]
    check('each payer got the own share back in full', len(pays) == 2 and all(float(a or 0) == float(b or 0) > 0 for a, b in pays), pays)
    money(f['admin'], o['id'], 'the split refund')
    return o['id']


FIX = {}


def main():
    org_cleanup.purge_junk_bus_terminals()
    f = fixture()
    FIX['f'] = f
    paid = guardian_part(f)
    blocks_part(f)
    race_part(f)
    split_id = split_child_part(f)
    print('\n=== money after the bus steps ===')
    if paid:
        s, r = call('POST', f'/api/orders/{paid[-1]}/cancel', None, f['cust'])
        check('the family order is cancelled more than 12 h ahead (full refund)', s == 200, (s, r))
        time.sleep(3)
    ok, line = money_check.orders(f['admin'], (paid or []) + ([split_id] if split_id else []))
    check('money rule over the paid bus orders', ok, line)


def cleanup():
    ids = ','.join("'" + o + "'" for o in tb.created_orgs)
    if ids:
        psql('bus_db', f'DELETE FROM seat_blocks WHERE organization_id IN ({ids}) OR trip_id IN (SELECT id FROM trips WHERE organization_id IN ({ids}))')
    if tb.emails:
        q = ','.join("'" + e + "'" for e in tb.emails)
        psql('crm_db', f'DELETE FROM friendships WHERE requester_id IN (SELECT id FROM customers WHERE email IN ({q})) '
                       f'OR addressee_id IN (SELECT id FROM customers WHERE email IN ({q}))')
    tb.cleanup()


if __name__ == '__main__':
    MODS = {'tb': tb, 'main': globals()}
    if keep_helper.REMOVE is not None:  # --remove TAG: clean what a --keep run left
        kept = keep_helper.restore(__file__, MODS)
        cleanup()
        keep_helper.done(kept)
        sys.exit(0)
    try:
        main()
    finally:
        if keep_helper.KEEP:
            keep_helper.save(__file__, MODS, FIX['f'].get('accounts', {}) if FIX else {})
        else:
            cleanup()
    failed = [n for n, ok in tb.results if not ok]
    print(f"\nRESULT: {len(tb.results) - len(failed)} passed, {len(failed)} failed")
    sys.exit(1 if failed else 0)
