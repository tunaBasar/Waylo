#!/usr/bin/env python3
"""Preparation of the staff personas, round 3 (hog 01.01.2027, notes/feedback/2027-01-01/CALISAN-DENEME.md).

Through the public API as the owners of the persona companies (their passwords are reset with "Şifremi unuttum" and the
code from Mailpit). Idempotent: accounts, roles and the prepared trip/rentals/departure/bookings are reused while they
still fit (the ids are kept in /tmp/waylo-persona/hazir/_state.json). Writes /tmp/waylo-persona/hazir/<persona>.json
(0600): e-mail, password, company, what was prepared and what is artificial (written straight into the database because
a time rule of the product would refuse it through the API).

  python3 scripts/persona-hazirlik.py                # all four
  python3 scripts/persona-hazirlik.py --only z1,y6   # some of them
  python3 scripts/persona-hazirlik.py --check        # accounts only: owner passwords reset, staff accounts made, no data

Personas: z1-muavin (Yeni Yol Turizm, bus), z2-tezgah (Kaya Oto, car), z3-rehber (Ege Kervan, tours),
y6-resepsiyon (Kaş Mavi Konak, hotel staff).
"""
import argparse
import datetime
import importlib.util
import json
import os
import pathlib
import re
import secrets
import sys
import time
import urllib.parse
import urllib.request
from zoneinfo import ZoneInfo

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
_spec = importlib.util.spec_from_file_location('car_base', HERE / 'test-car-order.py')
co = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(co)
call, data, err, psql = co.call, co.data, co.err, co.psql
from passenger_identity import tckn  # noqa: E402

IST = ZoneInfo('Europe/Istanbul')
MAILPIT = os.environ.get('MAILPIT_URL', 'http://localhost:8025')
OUT = pathlib.Path('/tmp/waylo-persona/hazir')
STATE = OUT / '_state.json'
DOMAIN = 'persona.walkthrough.dev'
LEGAL_VERSION = 'taslak-2026-12-31'
JPEG = co._LICENCE_JPEG

OWNERS = {
    'bus': ('s3-otobus-firmasi-2@' + DOMAIN, 'Yeni Yol Turizm Ltd'),
    'car': ('s2-arac-kiralama-2@' + DOMAIN, 'Kaya Oto Kiralama Test Ltd'),
    'tour': ('s4-seyahat-acentesi-2@' + DOMAIN, 'Ege Kervan Turizm Seyahat Acentesi A.Ş.'),
    'hotel': ('s1-butik-otel-2@' + DOMAIN, 'Kaş Mavi Konak Butik Otel Ltd'),
}
STAFF = {
    'z1-muavin': ('Serkan', 'Muavin', 'bus'),
    'z2-tezgah': ('Onur', 'Tezgah', 'car'),
    'z3-rehber': ('Melis', 'Rehber', 'tour'),
    'y6-resepsiyon': ('Yasemin', 'Resepsiyon', 'hotel'),
}
CUSTOMERS = [('hz-musteri-1', 'Ayşe', 'Demir'), ('hz-musteri-2', 'Mehmet', 'Kaya'), ('hz-musteri-3', 'Elif', 'Şahin'),
             ('hz-musteri-4', 'Can', 'Yıldız')]

state = {}
log_lines = []


def say(line):
    print(line, flush=True)
    log_lines.append(line)


def load_state():
    global state
    state = json.loads(STATE.read_text()) if STATE.exists() else {}
    state.setdefault('passwords', {})
    state.setdefault('made', {})


def save_state():
    OUT.mkdir(parents=True, exist_ok=True)
    os.chmod(OUT, 0o700)
    STATE.write_text(json.dumps(state, ensure_ascii=False, indent=2))
    os.chmod(STATE, 0o600)


def write_persona(pid, body):
    p = OUT / f'{pid}.json'
    p.write_text(json.dumps(body, ensure_ascii=False, indent=2))
    os.chmod(p, 0o600)
    say(f'  -> {p}')


def new_password():
    return 'Hz1' + secrets.token_urlsafe(14)


# ---------------------------------------------------------------------------------------------------------------- mail

def mail_code(to, after, timeout=60):
    """Newest 6-digit code mailed to `to` after the instant `after` (epoch seconds)."""
    end = time.time() + timeout
    while time.time() < end:
        try:
            q = urllib.parse.quote('to:' + to)
            with urllib.request.urlopen(f'{MAILPIT}/api/v1/search?query={q}', timeout=10) as r:
                msgs = json.loads(r.read()).get('messages') or []
            for m in msgs:
                created = datetime.datetime.fromisoformat(m['Created'].replace('Z', '+00:00')).timestamp()
                if created < after - 2:
                    continue
                with urllib.request.urlopen(f"{MAILPIT}/api/v1/message/{m['ID']}", timeout=10) as r:
                    body = json.loads(r.read())
                hit = re.search(r'\b(\d{3}) ?(\d{3})\b', (body.get('Text') or '') + ' ' + (body.get('HTML') or ''))
                if hit:
                    return hit.group(1) + hit.group(2)
        except (OSError, ValueError, KeyError):
            pass
        time.sleep(2)
    return None


# ------------------------------------------------------------------------------------------------------------ accounts

def try_login(email, pw):
    if not pw:
        return None
    s, b, _ = call('POST', '/api/auth/login', {'email': email, 'password': pw})
    return (data(b) or {}).get('token') if s == 200 else None


def reset_password(email):
    """Şifremi unuttum: the code from Mailpit, a new password kept in the state."""
    for _ in range(6):  # the gateway limits forgot-password per minute (429): wait and try again
        t0 = time.time()
        s, _b, _ = call('POST', '/api/auth/forgot-password', {'email': email})
        if s != 429:
            break
        time.sleep(20)
    code = mail_code(email, t0)
    if not code:
        sys.exit(f'HATA: no reset code for {email} in Mailpit')
    pw = new_password()
    s, b, _ = call('POST', '/api/auth/reset-password', {'email': email, 'code': code, 'newPassword': pw})
    if s != 200:
        sys.exit(f'HATA: reset-password {email} -> {s} {err(b)}')
    state['passwords'][email] = pw
    save_state()
    return pw


def owner_token(kind):
    email, _company = OWNERS[kind]
    tok = try_login(email, state['passwords'].get(email))
    if tok:
        return tok
    tok = try_login(email, reset_password(email))
    if not tok:
        sys.exit(f'HATA: owner login {email}')
    return tok


def ensure_user(local, first, last):
    """Registered and verified (code from Mailpit); an existing account of ours gets a new password the same way."""
    email = f'{local}@{DOMAIN}'
    tok = try_login(email, state['passwords'].get(email))
    if tok:
        return email, tok
    pw = new_password()
    t0 = time.time()
    s, b, _ = call('POST', '/api/auth/register', {'firstName': first, 'lastName': last, 'email': email, 'password': pw})
    if s in (200, 201):
        state['passwords'][email] = pw
        save_state()
        code = mail_code(email, t0)
        if not code:
            sys.exit(f'HATA: no verification code for {email}')
        s, b, _ = call('POST', '/api/auth/verify-email', {'email': email, 'code': code})
        if s != 200:
            sys.exit(f'HATA: verify-email {email} -> {s} {err(b)}')
        time.sleep(13)  # gateway register limit 5/min
    else:
        pw = reset_password(email)
    tok = try_login(email, state['passwords'][email])
    if not tok:
        sys.exit(f'HATA: login {email} (unverified?)')
    return email, tok


def org_id(kind):
    _email, company = OWNERS[kind]
    oid = psql('auth_db', f"SELECT id FROM organizations WHERE name = '{company}' LIMIT 1")
    if not oid:
        sys.exit(f'HATA: company {company} not found')
    return oid


def ensure_role(owner, org, email, role, hotel_id=None):
    s, b, _ = call('GET', f'/api/organizations/{org}/members', token=owner)
    for m in data(b) or []:
        if str(m.get('email', '')).lower() == email.lower() and any(
                (r.get('role') if isinstance(r, dict) else r) == role for r in (m.get('roles') or [m.get('role')])):
            return 'already'
    body = {'email': email, 'role': role}
    if hotel_id:
        body['hotelId'] = hotel_id
    s, b, _ = call('POST', f'/api/organizations/{org}/role-grants', body, owner)
    if s not in (200, 201):
        sys.exit(f'HATA: role grant {role} {email} -> {s} {err(b)} {b}')
    return 'granted'


def customers(n):
    return [ensure_user(local, first, last) + (f'{first} {last}',) for local, first, last in CUSTOMERS[:n]]


def pay(tok, oid):
    call('POST', f'/api/orders/{oid}/legal-acceptance', {'documentVersion': LEGAL_VERSION, 'channel': 'WEB'}, tok)
    s, b, _ = call('POST', f'/api/payments/orders/{oid}/intent', None, tok)
    i = data(b) or {}
    s, b, _ = call('POST', f"/api/payments/intents/{i.get('id')}/confirm", {'paymentToken': 'TEST_OK'}, tok)
    st = (data(call('GET', f'/api/orders/{oid}', token=tok)[1]) or {}).get('status')
    if st != 'CONFIRMED':
        sys.exit(f'HATA: payment of {oid}: {s} {err(b)} -> {st}')


SHORT_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'


def short_codes(tok, oid):
    """What the customer holds in his hand (D140): the short code of each voucher of the order, as the customer sees it."""
    vs = data(call('GET', f'/api/orders/{oid}/vouchers', token=tok)[1]) or []
    return [{'shortCode': v.get('shortCode'), 'description': v.get('description'), 'status': v.get('status'),
             'validFrom': v.get('validFrom')} for v in vs]


def wrong_code(real):
    """A well-formed short code that is none of `real` (8 signs of the alphabet, shown ABCD-EFGH)."""
    taken = {(c or '').replace('-', '') for c in real}
    while True:
        c = ''.join(secrets.choice(SHORT_ALPHABET) for _ in range(8))
        if c not in taken:
            return c[:4] + '-' + c[4:]


def staff_body(pid, email, company, prepared, artificial, extra=None):
    return dict({'persona': pid, 'email': email, 'password': state['passwords'][email], 'company': company,
                 'prepared': prepared, 'artificial': artificial,
                 'preparedAt': datetime.datetime.now(IST).isoformat(timespec='seconds')}, **(extra or {}))


def iso(dt):
    return dt.strftime('%Y-%m-%dT%H:%M:00')


# ------------------------------------------------------------------------------------------------------------------ z1

def prepare_z1(check):
    pid = 'z1-muavin'
    first, last, kind = STAFF[pid]
    owner, org = owner_token(kind), org_id(kind)
    email, _ = ensure_user(pid, first, last)
    if check:
        return say(f'{pid}: owner and staff log in, org {org}')
    say(f'{pid}: role {ensure_role(owner, org, email, "ORGANIZATION_STAFF")}')
    P = f'/api/bus-partner/organizations/{org}'
    made = state['made'].get(pid) or {}
    trip = made.get('trip')
    now = datetime.datetime.now(IST)
    if trip and datetime.datetime.fromisoformat(made['departure']) > now + datetime.timedelta(minutes=40):
        say(f'  trip {trip} still fits (departs {made["departure"]}), reused')
        return write_persona(pid, staff_body(pid, email, OWNERS[kind][1], made['prepared'], made['artificial']))
    buses = data(call('GET', P + '/buses', token=owner)[1]) or []
    bus = buses[0]['id'] if buses else sys.exit('HATA: Yeni Yol has no bus')
    trips = data(call('GET', P + '/trips', token=owner)[1]) or []
    trips = trips.get('items', trips) if isinstance(trips, dict) else trips
    model = next((t for t in trips if len(t.get('stops') or []) >= 2), None) or sys.exit('HATA: no trip to copy the terminals from')
    t_from, t_to = model['stops'][0], model['stops'][-1]
    start = (now + datetime.timedelta(minutes=90)).replace(second=0, microsecond=0)
    end = start + datetime.timedelta(hours=5)
    body = {'busId': bus, 'code': 'HZ' + start.strftime('%H%M'), 'currency': 'TRY',
            'stops': [{'terminalId': t_from['terminalId'], 'arrivalAt': iso(start), 'departureAt': iso(start)},
                      {'terminalId': t_to['terminalId'], 'arrivalAt': iso(end), 'departureAt': iso(end)}],
            'fares': [{'fromSeq': 0, 'toSeq': 1, 'price': 750}]}
    s, b, _ = call('POST', P + '/trips', body, owner)
    trip = (data(b) or {}).get('id') or sys.exit(f'HATA: trip create {s} {err(b)} {b}')
    say(f'  trip {trip} {t_from.get("city")} -> {t_to.get("city")} departs {start:%H:%M}')
    contact = {'contactPhone': '+90 532 000 00 00', 'kvkkConsent': True}
    (e1, c1, n1), (e2, c2, n2), (e3, c3, n3) = customers(3)
    adult = '1984-05-06'
    child_birth = (start.date().replace(year=start.year - 8)).isoformat()

    def order(tok, mail, passengers):
        s, b, _ = call('POST', '/api/orders/bus', dict({'tripId': trip, 'fromSeq': 0, 'toSeq': 1, 'passengers': passengers,
                                                        'contactEmail': mail}, **contact), tok)
        o = data(b) or {}
        if not o.get('id'):
            sys.exit(f'HATA: bus order {s} {err(b)} {b}')
        pay(tok, o['id'])
        return o

    def pax(seat, name, gender='MALE', birth=adult, **extra):
        return dict({'seatNo': seat, 'name': name, 'gender': gender, 'identityType': 'TCKN', 'identityNumber': tckn(700000 + seat),
                     'birthDate': birth}, **extra)

    fam = order(c1, e1, [pax(10, n1, 'FEMALE'), pax(11, 'Ali Demir'), pax(12, 'Zeynep Demir', 'FEMALE', child_birth, guardianSeatNo=10,
                                                                             guardianPhone='0532 111 22 33')])
    single = order(c2, e2, [pax(20, n2)])
    # the special request must be written before the payment (SPECIAL_REQUEST_CLOSED after it)
    s, b, _ = call('POST', '/api/orders/bus', dict({'tripId': trip, 'fromSeq': 0, 'toSeq': 1, 'passengers': [pax(24, n3, 'FEMALE')],
                                                    'contactEmail': e3}, **contact), c3)
    wish = data(b) or sys.exit(f'HATA: bus order {s} {err(b)}')
    item = next(i for i in wish['items'] if i['vertical'] == 'BUS')
    s, b, _ = call('PUT', f"/api/orders/{wish['id']}/items/{item['id']}/special-request",
                   {'text': 'Koltuk değneğim var, binişte yardım lütfen.'}, c3)
    sr = 'ok' if s == 200 else f'{s} {err(b)}'
    pay(c3, wish['id'])
    s, b, _ = call('POST', f'{P}/trips/{trip}/seat-blocks', {'fromSeq': 0, 'toSeq': 1, 'name': 'Gişe satışı (kâğıt bilet)',
                                                             'seats': [{'seatNo': 30, 'gender': 'MALE'}, {'seatNo': 31, 'gender': 'MALE'}]}, owner)
    paper = 'ok' if s == 201 else f'{s} {err(b)}'
    prepared = {'trip': trip, 'code': body['code'], 'departure': start.isoformat(), 'route': f"{t_from.get('city')} -> {t_to.get('city')}",
                'passengers': 7, 'orders': {'family of 3 with a child (seats 10-12)': fam['id'], 'single (seat 20)': single['id'],
                                            'single with a special request (seat 24)': wish['id']},
                'specialRequest': sr, 'companySaleOnPaper (seats 30-31)': paper}
    # D140: what the passengers hold in their hands
    hands = {'family (seats 10-12), ' + n1: short_codes(c1, fam['id']), 'single (seat 20), ' + n2: short_codes(c2, single['id']),
             'special request (seat 24), ' + n3: short_codes(c3, wish['id'])}
    prepared['inHand'] = {
        'shortCodes': hands,
        'saysOnlyHisName': {'name': n2, 'seat': 20, 'note': 'phone dead, no code: he only says his name'},
        'wrongCode': {'code': wrong_code([v['shortCode'] for vs in hands.values() for v in vs]),
                      'note': 'well-formed, belongs to no voucher: redeem answers INVALID'}}
    artificial = ['none: created through the partner and customer API; the 3 customers are hz-musteri-1..3@' + DOMAIN]
    state['made'][pid] = {'trip': trip, 'departure': start.isoformat(), 'prepared': prepared, 'artificial': artificial}
    save_state()
    write_persona(pid, staff_body(pid, email, OWNERS[kind][1], prepared, artificial))


# ------------------------------------------------------------------------------------------------------------------ z2

def prepare_z2(check):
    pid = 'z2-tezgah'
    first, last, kind = STAFF[pid]
    owner, org = owner_token(kind), org_id(kind)
    email, _ = ensure_user(pid, first, last)
    if check:
        return say(f'{pid}: owner and staff log in, org {org}')
    say(f'{pid}: role {ensure_role(owner, org, email, "ORGANIZATION_STAFF")}')
    made = state['made'].get(pid)
    today = datetime.datetime.now(IST).date().isoformat()
    if made and made.get('day') == today:
        say('  rentals of today exist, reused')
        return write_persona(pid, staff_body(pid, email, OWNERS[kind][1], made['prepared'], made['artificial']))
    P = f'/api/partner/organizations/{org}'
    branches = data(call('GET', P + '/branches', token=owner)[1]) or []
    branch = branches[0]['id'] if branches else sys.exit('HATA: Kaya Oto has no branch')
    rates = data(call('GET', P + '/rates', token=owner)[1]) or []
    rate = rates[0] if rates else {'category': 'ECONOMY', 'transmission': 'MANUAL'}
    admin = co.login(co.env_value('WAYLO_BOOTSTRAP_ADMIN_EMAIL'), co.env_value('WAYLO_BOOTSTRAP_ADMIN_PASSWORD'))
    (e1, c1, n1), (e2, c2, n2) = [customers(4)[3], customers(2)[1]]
    for tok in (c1, c2):
        co.ensure_driver_licence(tok, admin)
    now = datetime.datetime.now(IST).replace(second=0, microsecond=0)

    def car(tok, pick, days):
        """Orders the first free window from `pick` on (earlier guests may have the car): then 10:00 of the next 11 days."""
        # the first try at `pick`, then 10:00 of the following days (inside the branch's opening hours)
        tries = [pick] + [(pick + datetime.timedelta(days=d)).replace(hour=10, minute=30) for d in range(1, 12)]
        s = 409
        for p in tries:
            for r in rates or [rate]:  # a priced class may have no sellable car (documents): try each class
                for _ in range(4):  # the gateway limits orders per minute: wait when it says so
                    s, b, _ = call('POST', '/api/orders/car', {'pickupBranchId': branch, 'returnBranchId': branch, 'category': r['category'],
                                                              'transmission': r['transmission'], 'pickupAt': iso(p),
                                                              'returnAt': iso(p + datetime.timedelta(days=days)), 'driverAge': 35}, token=tok)
                    if s != 429:
                        break
                    time.sleep(25)
                if s != 409:
                    break
            if s != 409:
                break
            say(f'  car busy {iso(p)} +{days} d')
        o = data(b) or {}
        if not o.get('id'):
            sys.exit(f'HATA: car order {s} {err(b)} {b}')
        pay(tok, o['id'])
        return o, p

    # the product wants a pickup at least 2 hours ahead on :00/:30, and the company's one priced car may be rented:
    # both rentals are ordered in the first free windows and their times are moved afterwards (see artificial)
    lead = now + datetime.timedelta(hours=2, minutes=10)
    lead = lead.replace(minute=0) + datetime.timedelta(minutes=30 if lead.minute < 30 else 60)
    hand, hand_at = car(c1, lead, 1)
    back, _ = car(c2, hand_at + datetime.timedelta(days=1, hours=1), 1)
    hand_item, back_item = hand['items'][0], back['items'][0]
    rental_hand = psql('package_booking_db', f"SELECT fulfillment_ref FROM order_items WHERE id='{hand_item['id']}'")
    rental_back = psql('package_booking_db', f"SELECT fulfillment_ref FROM order_items WHERE id='{back_item['id']}'")
    # handover now: the voucher opens now, the rental starts in 15 minutes
    pick_now = now + datetime.timedelta(minutes=15)
    psql('car_rental_db', f"UPDATE rentals SET pickup_at = '{iso(pick_now)}+03' WHERE id='{rental_hand}'")
    psql('package_booking_db', f"UPDATE vouchers SET valid_from = now() - interval '5 minutes' WHERE order_item_id='{hand_item['id']}'")
    # returns today: handed over yesterday with km, fuel and a photo, due back at 18:00 today
    vs = data(call('GET', f"/api/orders/{back['id']}/vouchers", token=c2)[1]) or []
    v = next(x for x in vs if x.get('orderItemId') == back_item['id'])
    psql('package_booking_db', f"UPDATE vouchers SET valid_from = now() - interval '1 hour' WHERE id='{v['voucherId']}'")
    s, b, _ = call('POST', f'{P}/vouchers/redeem', {'payload': v['payload'], 'pickupOdometer': 48210, 'pickupFuel': 6}, token=owner)
    handed = 'ok' if s == 200 else f'{s} {err(b)}'
    call('POST', f'{P}/rentals/{rental_back}/pickup-values', {'pickupOdometer': 48210, 'pickupFuel': 6}, token=owner)
    mp, ctype = co.multipart({}, 'teslim.jpg', JPEG)
    s, b, _ = call('POST', f'{P}/rentals/{rental_back}/pickup/photos', token=owner, raw=mp, headers={'Content-Type': ctype})
    photo = 'ok' if s in (200, 201) else f'{s} {err(b)}'
    y = now - datetime.timedelta(days=1)
    due = now.replace(hour=18, minute=0) if now.hour < 17 else now + datetime.timedelta(hours=1)
    psql('car_rental_db', f"UPDATE rentals SET pickup_at = '{iso(y.replace(hour=10, minute=0))}+03', return_at = '{iso(due)}+03' "
                          f"WHERE id='{rental_back}'")
    prepared = {'handOverNow': {'order': hand['id'], 'rental': rental_hand, 'driver': n1, 'pickupAt': iso(pick_now), 'licence': 'APPROVED'},
                'returnsToday': {'order': back['id'], 'rental': rental_back, 'driver': n2, 'handedOver': handed, 'km': 48210,
                                 'fuel': '6/8', 'photo': photo, 'returnAt': iso(due)}}
    # D140: what the drivers hold in their hands
    hands = {'hand-over now, ' + n1: short_codes(c1, hand['id']), 'returns today, ' + n2: short_codes(c2, back['id'])}
    prepared['inHand'] = {
        'shortCodes': hands,
        'saysOnlyHisName': {'name': n1, 'note': 'phone dead, no code: he only says his name and shows the licence'},
        'wrongCode': {'code': wrong_code([v['shortCode'] for vs in hands.values() for v in vs]),
                      'note': 'well-formed, belongs to no voucher: redeem answers INVALID'}}
    artificial = ['orders made in the first free windows of the car (at least 2 h ahead, :00/:30), then in car_rental_db rentals.pickup_at of the hand-over '
                  'rental moved to 15 minutes from now and its voucher opened now (package_booking_db vouchers.valid_from)',
                  'the returning rental was scanned with km/fuel/photo now, then its pickup_at set to yesterday 10:00 and '
                  'return_at to today ' + due.strftime('%H:%M'),
                  'order_items keep the original (ordered) times; only the rental rows show the moved times']

    state['made'][pid] = {'day': today, 'prepared': prepared, 'artificial': artificial}
    save_state()
    write_persona(pid, staff_body(pid, email, OWNERS[kind][1], prepared, artificial))


# ------------------------------------------------------------------------------------------------------------------ z3

def ensure_sales_close(P, tour, owner, hours=2):
    """V59: tour sales close 24 h before the start by default; the same-day departure of z3 needs the agency's value 2.
    A published tour is edited as the agency does it: withdraw, save, submit; the admin publishes it again."""
    full = data(call('GET', f"{P}/{tour['id']}", token=owner)[1]) or {}
    facts = full.get('facts') or {}
    if facts.get('salesCloseHours') in (None, hours):  # None: the server has no V59 yet, nothing to set
        return
    keys = ('title', 'summary', 'description', 'departureCity', 'places', 'days', 'nights', 'plan', 'included', 'excluded',
            'meetingPoint', 'languages', 'minAge', 'maxAge', 'accessibilityNote', 'freeCancelDays', 'priceAdult',
            'priceChild', 'childMaxAge', 'singleSupplement')
    body = {k: full.get(k) for k in keys}
    body['facts'] = dict(facts, salesCloseHours=hours)
    call('POST', f"{P}/{tour['id']}/withdraw", {}, owner)
    s, b, _ = call('PUT', f"{P}/{tour['id']}", body, owner)
    if s != 200:
        sys.exit(f'HATA: sales close {s} {err(b)}')
    call('POST', f"{P}/{tour['id']}/submit", {}, owner)
    admin = co.login(co.env_value('WAYLO_BOOTSTRAP_ADMIN_EMAIL'), co.env_value('WAYLO_BOOTSTRAP_ADMIN_PASSWORD'))
    s, b, _ = call('POST', f"/api/admin/tours/{tour['id']}/publish", {}, admin)
    if s != 200:
        sys.exit(f'HATA: publish after sales close {s} {err(b)}')
    say(f'  {tour.get("title")}: satış kalkıştan {hours} saat önce kapanır (V59)')


def prepare_z3(check):
    pid = 'z3-rehber'
    first, last, kind = STAFF[pid]
    owner, org = owner_token(kind), org_id(kind)
    email, _ = ensure_user(pid, first, last)
    if check:
        return say(f'{pid}: owner and staff log in, org {org}')
    say(f'{pid}: role {ensure_role(owner, org, email, "ORGANIZATION_STAFF")}')
    made = state['made'].get(pid)
    now = datetime.datetime.now(IST).replace(second=0, microsecond=0)
    if made and made.get('day') == now.date().isoformat() and made.get('prepared'):
        say('  departure of today exists, reused')
        return write_persona(pid, staff_body(pid, email, OWNERS[kind][1], made['prepared'], made['artificial']))
    P = f'/api/partner/organizations/{org}/tours'
    tours = [t for t in data(call('GET', P, token=owner)[1]) or [] if t.get('status') == 'PUBLISHED']
    tour = tours[0] if tours else sys.exit('HATA: Ege Kervan has no published tour')
    ensure_sales_close(P, tour, owner)
    half = (made or {}).get('departureOnly') or {}
    if half.get('day') == now.date().isoformat():
        dep, start = half['id'], datetime.datetime.fromisoformat(half['start'])
    else:
        start = now + datetime.timedelta(hours=3)
        s, b, _ = call('POST', f"{P}/{tour['id']}/departures", {'date': start.date().isoformat(), 'time': start.strftime('%H:%M'),
                                                              'capacity': 20}, owner)
        dep = (data(b) or {}).get('id') or sys.exit(f'HATA: departure {s} {err(b)} {b}')
        state['made'][pid] = {'departureOnly': {'day': now.date().isoformat(), 'id': dep, 'start': start.isoformat()}}
        save_state()
    (e1, c1, n1), (e2, c2, n2), (e3, c3, n3) = customers(3)

    def person(first_name, last_name, birth, **extra):
        return dict({'firstName': first_name, 'lastName': last_name, 'identityType': 'TCKN',
                     'identityNumber': tckn(secrets.randbelow(10 ** 8)), 'birthDate': birth}, **extra)

    kid = lambda years: (start.date().replace(year=start.year - years) - datetime.timedelta(days=40)).isoformat()  # noqa: E731

    def order(tok, mail, travellers):
        s, b, _ = call('POST', '/api/orders/package', {'items': [{'vertical': 'TOUR', 'contactPhone': '+905320000000', 'contactEmail': mail,
                                                                  'tour': {'departureId': dep, 'singleRooms': 0, 'travellers': travellers}}]}, tok)
        o = data(b) or {}
        if not o.get('id'):
            sys.exit(f'HATA: tour order {s} {err(b)} {b}')
        pay(tok, o['id'])
        return o['id']

    # z3: adults give their own phone (optional), so the guide no longer sees the buyer's number six times
    o1 = order(c1, e1, [person('Ayşe', 'Demir', '1984-05-06', phone='+905321112233'), person('Ali', 'Demir', '1982-02-11', phone='+905321117788'),
                        person('Zeynep', 'Demir', kid(9), guardianOf=1, guardianPhone='+905321112233')])
    o2 = order(c2, e2, [person('Mehmet', 'Kaya', '1979-09-30', phone='+905324445566'), person('Efe', 'Kaya', kid(12), guardianOf=1, guardianPhone='+905324445566')])
    o3 = order(c3, e3, [person('Elif', 'Şahin', '1991-12-01')])
    prepared = {'tour': tour.get('title'), 'departure': dep, 'startsAt': start.isoformat(), 'participants': 6, 'children': 2,
                'orders': {'family of 3': o1, 'parent and child': o2, 'single': o3},
                'specialRequest': 'not possible: special requests exist for hotel, car and bus items only (D129), not for tours'}
    artificial = ['none: a departure today 3 hours from now through the partner API, orders through the customer API']
    state['made'][pid] = {'day': now.date().isoformat(), 'prepared': prepared, 'artificial': artificial}
    save_state()
    write_persona(pid, staff_body(pid, email, OWNERS[kind][1], prepared, artificial))


# ------------------------------------------------------------------------------------------------------------------ y6

def prepare_y6(check):
    pid = 'y6-resepsiyon'
    first, last, kind = STAFF[pid]
    owner, org = owner_token(kind), org_id(kind)
    email, _ = ensure_user(pid, first, last)
    hotel = psql('hotel_db', f"SELECT id FROM hotels WHERE organization_id='{org}' AND publication_status='PUBLISHED' LIMIT 1")
    if check:
        return say(f'{pid}: owner and staff log in, org {org}, hotel {hotel}')
    say(f'{pid}: role {ensure_role(owner, org, email, "HOTEL_STAFF", hotel)}')
    today = datetime.datetime.now(IST).date()
    made = state['made'].get(pid)
    if made and made.get('day') == today.isoformat():
        say('  bookings of today exist, reused')
        return write_persona(pid, staff_body(pid, email, OWNERS[kind][1], made['prepared'], made['artificial']))
    tomorrow, after = today + datetime.timedelta(days=1), today + datetime.timedelta(days=3)
    types = data(call('GET', f'/api/hotels/{hotel}/room-types', token=owner)[1]) or []
    plans = data(call('GET', f'/api/hotels/{hotel}/rate-plans', token=owner)[1]) or []
    room = next((t for t in types if t.get('code') == 'STD'), types[0] if types else None) or sys.exit('HATA: no room type')
    plan = plans[0] if plans else sys.exit('HATA: no rate plan')
    (e1, c1, n1), (e2, c2, n2), (e3, c3, n3) = customers(3)

    def book(tok, rooms, adults, check_in, check_out, do_pay=True):
        for rt in [room] + [x for x in types if x is not room]:  # a room type may be sold out on these nights
            for pl in plans:
                s, b, _ = call('POST', '/api/quotes', {'hotelId': hotel, 'roomTypeId': rt['id'], 'ratePlanId': pl['id'], 'checkIn': str(check_in),
                                                      'checkOut': str(check_out), 'rooms': rooms, 'adults': adults, 'childrenAges': []}, tok)
                if (data(b) or {}).get('quoteId'):
                    break
            if (data(b) or {}).get('quoteId'):
                break
        q = data(b) or {}
        if not q.get('quoteId'):
            sys.exit(f'HATA: quote {s} {err(b)} {b}')
        s, b, _ = call('POST', '/api/orders/hotel', {'quoteId': q['quoteId']}, tok)
        o = data(b) or {}
        if not o.get('id'):
            sys.exit(f'HATA: hotel order {s} {err(b)} {b}')
        if do_pay:
            pay(tok, o['id'])
        return o

    two = book(c1, 2, 4, tomorrow, after, do_pay=False)
    item = two['items'][0]
    # before the payment: the text closes once the order is paid
    s, b, _ = call('PUT', f"/api/orders/{two['id']}/items/{item['id']}/special-request",
                   {'text': 'Odalar yan yana olabilir mi? Geç saatte (23:00 gibi) varacağız.'}, c1)
    sr = 'ok' if s == 200 else f'{s} {err(b)}'
    pay(c1, two['id'])
    late = book(c2, 1, 2, tomorrow, after, do_pay=False)
    time.sleep(90)  # "paid late": pays a minute and a half after the order, inside the 15 minute hold
    pay(c2, late['id'])
    gone = book(c3, 1, 1, tomorrow, after)
    s, b, _ = call('POST', f"/api/orders/{gone['id']}/cancel", None, c3)
    cancelled = 'ok' if s == 200 else f'{s} {err(b)}'
    s, b, _ = call('POST', f'/api/hotels/{hotel}/own-sales', {'roomTypeId': room['id'], 'checkIn': str(tomorrow), 'checkOut': str(after),
                                                              'rooms': 1, 'guestName': 'Hüseyin Arslan (telefon)',
                                                              'note': 'Telefonla aradı, girişte nakit ödeyecek.'}, owner)
    phone = (data(b) or {}).get('id') or f'{s} {err(b)}'
    # today one departure: the stay must have started before today, which the API refuses; a phone booking of
    # yesterday to today is tried first, else a stay today -> tomorrow is booked and moved one day back in the database
    s, b, _ = call('POST', f'/api/hotels/{hotel}/own-sales', {'roomTypeId': room['id'], 'checkIn': str(today - datetime.timedelta(days=1)),
                                                              'checkOut': str(today), 'rooms': 1, 'guestName': 'Derya Koç (telefon)',
                                                              'note': 'Dün geldi, bugün çıkıyor.'}, owner)
    artificial = []
    if s in (200, 201):
        departure = {'phoneBooking': (data(b) or {}).get('id'), 'checkIn': str(today - datetime.timedelta(days=1)), 'checkOut': str(today)}
        artificial.append('none for the departure: a phone booking of yesterday to today was accepted by the API')
    else:
        departure = {'refused': f'own sale for yesterday -> {s} {err(b)}: no departure today prepared, the API refuses stays in the past'}
        artificial.append('departure today NOT prepared: every booking path refuses a check-in in the past')
    prepared = {'hotel': hotel, 'arrivalsTomorrow': {'twoRoomsWithSpecialRequest': two['id'], 'specialRequest': sr,
                                                    'paidLate (90 s after the order)': late['id'], 'cancelled': gone['id'],
                                                    'cancel': cancelled, 'phoneBooking': phone},
                'departureToday': departure}
    artificial.append('"paid late" means paid 90 seconds after the order, inside the hold (not after it ran out)')
    state['made'][pid] = {'day': today.isoformat(), 'prepared': prepared, 'artificial': artificial}
    save_state()
    write_persona(pid, staff_body(pid, email, OWNERS[kind][1], prepared, artificial))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--only', help='z1,z2,z3,y6')
    ap.add_argument('--check', action='store_true', help='accounts only (owner password reset, staff registration), no trips, rentals or bookings')
    args = ap.parse_args()
    load_state()
    OUT.mkdir(parents=True, exist_ok=True)
    os.chmod(OUT, 0o700)
    want = set((args.only or 'z1,z2,z3,y6').split(','))
    t0 = time.time()
    for key, fn in (('z1', prepare_z1), ('z2', prepare_z2), ('z3', prepare_z3), ('y6', prepare_y6)):
        if key in want:
            fn(args.check)
    say(f'done in {time.time() - t0:.0f} s')


if __name__ == '__main__':
    main()
