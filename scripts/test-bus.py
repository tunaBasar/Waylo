#!/usr/bin/env python3
"""Live test of the bus vertical through the gateway and the real bus-service + Postgres. Self-cleaning.

Needs bus-service running with BUS_SALES_ENABLED=true (default in compose is false):
  BUS_SALES_ENABLED=true docker compose up -d bus-service
Covers partner/org rules, documents and sellability, search, seat map, parallel holds on one seat
(exactly one success), idempotency, segment reuse, gender rule, confirm/release. Secrets are never printed.
BUS-COMPLIANCE-CONTRACT.md: agent identity gate (section 1), D1/B1 + agency contract (2), passenger data, contact and
KVKK consent (3), masking and the carrier manifest (3.3, 7), 12 h full refund / open-ticket coupon / company trip
cancel (5) on fixture trips 6 h and 30 h ahead, coupon used at another company.

  python3 scripts/test-bus.py
"""
import base64
import concurrent.futures
import datetime
import json
import pathlib
import secrets
import subprocess
import sys
import time
import urllib.error
import urllib.request
import uuid
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import org_cleanup  # noqa: E402  shared purge of junk test terminals
import service_token  # noqa: E402  signed X-Service-Token for direct /internal calls
import demo_tax  # noqa: E402  valid VKN for TAX_CERTIFICATE

BASE = 'http://localhost:8080'
BUS = 'http://localhost:8096'
ROOT = pathlib.Path(__file__).resolve().parent.parent
PDF = b'%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n'
PARALLEL = 12

results, created_orgs, emails, cities, order_ids, coupon_orders = [], [], [], [], [], []
CONTACT = {'contactPhone': '+90 532 000 00 00', 'contactEmail': 'yolcu@example.test', 'kvkkConsent': True}
DEMO_AGENT = {
    'tradeName': 'Waylo Seyahat Acentası (DEMO)', 'address': 'DEMO adres, Çankaya, Ankara',
    'authorizationNumber': 'F1-DEMO-0001', 'taxOffice': 'DEMO Vergi Dairesi', 'taxNumber': '0000000000',
    'mersisNumber': '0000000000000000', 'phone': '+90 000 000 00 00', 'email': 'acente-demo@waylo.test',
}


def env_value(key):
    for line in (ROOT / '.env').read_text().splitlines():
        if line.startswith(key + '='):
            return line.split('=', 1)[1].strip().strip('"').strip("'")
    return None




def call(method, path, body=None, token=None, base=BASE, headers=None, raw=None):
    h = {'Content-Type': 'application/json'}
    if token:
        h['Authorization'] = 'Bearer ' + token
    h.update(headers or {})
    data = raw if raw is not None else (json.dumps(body).encode() if body is not None else None)
    req = urllib.request.Request(base + path, data=data, method=method, headers=h)
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            b = r.read()
            return r.status, (json.loads(b) if b and r.headers.get('Content-Type', '').startswith('application/json') else b)
    except urllib.error.HTTPError as e:
        b = e.read()
        try:
            return e.code, json.loads(b)
        except ValueError:
            return e.code, b


def multipart(fields, filename, content):
    boundary = '----t' + uuid.uuid4().hex
    parts = [f'--{boundary}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode()
             for k, v in fields.items() if v is not None]
    parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="{filename}"\r\n'
                 f'Content-Type: application/octet-stream\r\n\r\n'.encode() + content + b'\r\n')
    parts.append(f'--{boundary}--\r\n'.encode())
    return b''.join(parts), 'multipart/form-data; boundary=' + boundary


def check(name, cond, detail=''):
    results.append((name, bool(cond)))
    print(('PASS ' if cond else 'FAIL ') + name + ('' if cond else f'  -> {detail}'))


def data(resp):
    return resp[1].get('data') if isinstance(resp[1], dict) else None


def err(resp):
    return resp[1].get('error') if isinstance(resp[1], dict) else None


def psql(db, sql):
    r = subprocess.run(['docker', 'exec', 'waylo-postgres', 'psql', '-U', 'waylo', '-d', db, '-tAc', sql],
                       capture_output=True, text=True)
    return r.stdout.strip() if r.returncode == 0 else ''


def login(email, password):
    s, b = call('POST', '/api/auth/login', {'email': email, 'password': password})
    if s != 200:
        sys.exit(f'login failed ({s})')
    return b['data']['token']


def jwt_sub(token):
    p = token.split('.')[1]
    return json.loads(base64.urlsafe_b64decode(p + '=' * (-len(p) % 4)))['sub']


def hold(trip, frm, to, passengers, key=None, user=None, contact=None):
    return call('POST', '/internal/bus-holds', dict({
        'tripId': trip, 'fromSeq': frm, 'toSeq': to, 'passengers': passengers,
        'principalUserId': user or str(uuid.uuid4()), 'idempotencyKey': key or 'bt-' + uuid.uuid4().hex,
        'orderCorrelationId': 'bus-test'}, **(CONTACT if contact is None else contact)),
        base=BUS, headers=service_token.headers('package-booking-service', 'bus-service'))


def tckn(seed):
    """Valid TCKN (official checksum algorithm) derived from a number, unique per seed."""
    d = [1] + [int(c) for c in str(seed).zfill(8)[-8:]]
    d.append(((sum(d[0:9:2]) * 7) - sum(d[1:9:2])) % 10)
    d.append(sum(d) % 10)
    return ''.join(str(x) for x in d)


# DECISIONS-3112 3.1: every passenger of a new bus hold gives a birth date (an adult here, see test-bus-guardian-blocks.py)
ADULT_BIRTH = '1990-05-01'


def pax(seat, gender='MALE'):
    return {'seatNo': seat, 'name': 'Test Yolcu', 'gender': gender, 'identityType': 'TCKN', 'identityNumber': tckn(seat),
            'birthDate': ADULT_BIRTH}


def cleanup_orders():
    if coupon_orders:
        src = ','.join("'" + o + "'" for o in coupon_orders)
        psql('pricing_db', f'DELETE FROM promo_reservations WHERE promo_code_id IN (SELECT id FROM promo_codes WHERE source_order_id IN ({src}))')
        psql('pricing_db', f'DELETE FROM campaigns WHERE id IN (SELECT campaign_id FROM promo_codes WHERE source_order_id IN ({src}))')
    if not order_ids:
        return
    ids = ','.join("'" + o + "'" for o in order_ids)
    psql('notification_db', f'DELETE FROM notifications WHERE booking_id IN ({ids})')
    psql('pricing_db', f'DELETE FROM promo_reservations WHERE order_id IN ({ids})')
    psql('payment_db', 'ALTER TABLE ledger_entries DISABLE TRIGGER trg_ledger_entries_no_update_delete')
    try:
        psql('payment_db', f'DELETE FROM ledger_entries WHERE order_id IN ({ids})')
        psql('payment_db', f'DELETE FROM escrow_items WHERE order_id IN ({ids})')
        psql('payment_db', f'DELETE FROM share_item_allocations WHERE payment_intent_id IN (SELECT id FROM payment_intents WHERE order_id IN ({ids}))')
        psql('payment_db', f'DELETE FROM payment_intents WHERE order_id IN ({ids})')
    finally:
        psql('payment_db', 'ALTER TABLE ledger_entries ENABLE TRIGGER trg_ledger_entries_no_update_delete')
    psql('package_booking_db', f'DELETE FROM vouchers WHERE order_item_id IN (SELECT id FROM order_items WHERE order_id IN ({ids}))')
    psql('package_booking_db', f'DELETE FROM order_items WHERE order_id IN ({ids})')
    psql('package_booking_db', f'DELETE FROM split_consent_codes WHERE share_id IN (SELECT id FROM order_split_shares WHERE order_id IN ({ids}))')
    psql('package_booking_db', f'DELETE FROM order_split_shares WHERE order_id IN ({ids})')
    psql('package_booking_db', f'DELETE FROM order_splits WHERE order_id IN ({ids})')
    psql('package_booking_db', f'DELETE FROM orders WHERE id IN ({ids})')


def cleanup():
    cleanup_orders()
    if created_orgs:
        ids = ','.join("'" + o + "'" for o in created_orgs)
        for k in psql('bus_db', f'SELECT storage_key FROM documents WHERE organization_id IN ({ids})').split():
            if all(c in '0123456789abcdef-' for c in k):
                subprocess.run(['docker', 'exec', 'waylo-bus-service', 'rm', '-f', '/data/bus-documents/' + k], capture_output=True)
        psql('bus_db', f'DELETE FROM tickets WHERE trip_id IN (SELECT id FROM trips WHERE organization_id IN ({ids}))')
        psql('bus_db', f'DELETE FROM bookings WHERE organization_id IN ({ids})')
        for t in ('trip_fares', 'trip_stops'):
            psql('bus_db', f'DELETE FROM {t} WHERE trip_id IN (SELECT id FROM trips WHERE organization_id IN ({ids}))')
        psql('bus_db', f'DELETE FROM organization_settings WHERE organization_id IN ({ids})')
        for t in ('trips', 'documents', 'buses'):
            psql('bus_db', f'DELETE FROM {t} WHERE organization_id IN ({ids})')
        psql('auth_db', f'DELETE FROM role_assignments WHERE scope_id IN ({ids})')
        psql('auth_db', f'DELETE FROM organization_memberships WHERE organization_id IN ({ids})')
        psql('auth_db', f'DELETE FROM organizations WHERE id IN ({ids})')
    for c in cities:
        psql('bus_db', f"DELETE FROM terminals WHERE city = '{c}'")
    # Terminals of earlier crashed runs (code-name cities like TA96d2a7 with the name '<city> Otogar') that no trip or schedule uses
    org_cleanup.purge_junk_bus_terminals()  # also junk trips/schedules whose stops all use such terminals
    if emails:
        q = ','.join("'" + e + "'" for e in emails)
        psql('crm_db', f'DELETE FROM customers WHERE email IN ({q})')
        psql('auth_db', f'DELETE FROM refresh_tokens WHERE user_id IN (SELECT id FROM users WHERE email IN ({q}))')
        psql('auth_db', f'DELETE FROM users WHERE email IN ({q})')


def main():
    org_cleanup.purge_junk_bus_terminals()  # start of run: leftovers of crashed runs must not stay customer-visible
    admin_email, admin_pw = env_value('WAYLO_BOOTSTRAP_ADMIN_EMAIL'), env_value('WAYLO_BOOTSTRAP_ADMIN_PASSWORD')
    email = f'bus-test-{uuid.uuid4().hex[:10]}@example.test'
    pw = 'Bt1' + secrets.token_urlsafe(16)
    emails.append(email)
    s, _ = call('POST', '/api/auth/register', {'firstName': 'Otobus', 'lastName': 'Test', 'email': email, 'password': pw})
    if s not in (200, 201):
        sys.exit(f'register failed ({s})')
    psql('auth_db', f"UPDATE users SET email_verified = true WHERE email = '{email}'")
    time.sleep(13)
    partner = login(email, pw)
    admin = login(admin_email, admin_pw)
    partner_id = jwt_sub(partner)

    # section 1: bus sales need a complete agent identity (demo values when missing, like the seed scripts)
    agent = data(call('GET', '/api/admin/bus-agent-profile', token=admin)) or {}
    if not agent.get('complete'):
        call('PUT', '/api/admin/bus-agent-profile', DEMO_AGENT, admin)
    check('agent profile complete (ADMIN)', (data(call('GET', '/api/admin/bus-agent-profile', token=admin)) or {}).get('complete') is True)
    check('agent profile is ADMIN only', call('GET', '/api/admin/bus-agent-profile', token=partner)[0] == 403)
    check('sales status open', (data(call('GET', '/api/bus-sales-status')) or {}).get('enabled') is True)

    # org rules
    s, b = call('POST', '/api/organizations', {'name': 'Bus Ind', 'businessType': 'BUS', 'legalType': 'INDIVIDUAL'}, partner)
    check('INDIVIDUAL bus org rejected (422)', s == 422, s)
    s, b = call('POST', '/api/organizations', {'name': 'Bus Test ' + uuid.uuid4().hex[:5], 'businessType': 'BUS', 'legalType': 'COMPANY'}, partner)
    check('BUS COMPANY org created', s in (200, 201) and b['data']['businessType'] == 'BUS', (s, b))
    oid = b['data']['id']
    created_orgs.append(oid)
    check('admin approves org', call('POST', f'/api/admin/organizations/{oid}/approve', token=admin)[0] == 200)
    P = f'/api/bus-partner/organizations/{oid}'

    s, _ = call('GET', P + '/buses', token=admin)
    check('admin without BUS_MANAGE denied (403)', s == 403, s)
    check('unauthenticated partner call is 401', call('GET', P + '/buses')[0] == 401)
    st = data(call('GET', P + '/status', token=partner))
    check('status: not sellable, 3 org docs missing (incl. agency contract), salesEnabled', st and st['sellable'] is False
          and len(st['missingOrgDocuments']) == 3 and 'AGENCY_CONTRACT' in st['missingOrgDocuments'] and st['salesEnabled'] is True, st)

    # terminals (admin) and bus
    tag = uuid.uuid4().hex[:6]
    ca, cb, cc = 'TA' + tag, 'TB' + tag, 'TC' + tag
    cities.extend([ca, cb, cc])
    term = {}
    for c in (ca, cb, cc):
        s, b = call('POST', '/api/admin/bus-terminals', {'city': c, 'name': c + ' Otogar'}, admin)
        term[c] = b['data']['id'] if s == 201 else None
    check('admin creates 3 terminals', all(term.values()), term)
    check('partner cannot create terminals via admin API', call('POST', '/api/admin/bus-terminals', {'city': 'x', 'name': 'y'}, partner)[0] == 403)
    s, b = call('POST', P + '/buses', {'plateNumber': '34 tst ' + str(secrets.randbelow(900) + 100), 'brand': 'Mercedes',
                                       'model': 'Tourismo', 'year': 2023, 'layout': 'TWO_PLUS_TWO', 'rowCount': 10}, partner)
    check('bus created: 40 seats, not sellable, 4 docs missing', s == 201 and b['data']['seatCount'] == 40
          and b['data']['sellable'] is False and len(b['data']['missingDocuments']) == 4, b)
    bus = b['data']['id']

    day = datetime.date.today() + datetime.timedelta(days=10)
    t = lambda h, m=0, d=0: f'{day + datetime.timedelta(days=d)}T{h:02d}:{m:02d}:00'
    trip_req = {'busId': bus, 'code': 'T' + tag, 'currency': 'TRY',
                'stops': [{'terminalId': term[ca], 'arrivalAt': t(22), 'departureAt': t(22)},
                          {'terminalId': term[cb], 'arrivalAt': t(1, 0, 1), 'departureAt': t(1, 15, 1)},
                          {'terminalId': term[cc], 'arrivalAt': t(5, 0, 1), 'departureAt': t(5, 0, 1)}],
                'fares': [{'fromSeq': 0, 'toSeq': 2, 'price': 500}, {'fromSeq': 0, 'toSeq': 1, 'price': 300},
                          {'fromSeq': 1, 'toSeq': 2, 'price': 250}]}
    bad = dict(trip_req, fares=[{'fromSeq': 0, 'toSeq': 1, 'price': 300}])
    check('trip without full-route fare rejected (INVALID_FARES)', err(call('POST', P + '/trips', bad, partner)) == 'INVALID_FARES')
    s, b = call('POST', P + '/trips', trip_req, partner)
    check('trip created', s == 201 and len(b['data']['stops']) == 3, (s, b))
    trip = b['data']['id']

    q = f'/api/bus-trips?fromCity={ca}&toCity={cc}&date={day}'
    check('no offers before documents (public, anonymous)', data(call('GET', q)) == [])

    far = str(datetime.date.today() + datetime.timedelta(days=400))
    past = str(datetime.date.today() - datetime.timedelta(days=1))

    def upload(dtype, number, valid, bus_id=None, content=PDF, name='belge.pdf', auth_type=None, path=None):
        body, ctype = multipart({'type': dtype, 'documentNumber': number, 'validUntil': valid, 'busId': bus_id,
                                 'authorizationType': auth_type}, name, content)
        return call('POST', (path or P) + '/documents', token=partner, raw=body, headers={'Content-Type': ctype})

    check('wrong magic bytes rejected (415)', upload('TAX_CERTIFICATE', demo_tax.demo_vkn('bus-test-1'), None, content=b'<html>x</html>')[0] == 415)
    # section 2.1: only scheduled carriers (D1/B1)
    for unscheduled in ('D2', 'B2'):
        r = upload('TRANSPORT_AUTHORIZATION', unscheduled + '-1', far, auth_type=unscheduled)
        check(f'{unscheduled} authorization rejected (UNSCHEDULED_AUTHORIZATION)', r[0] == 422 and err(r) == 'UNSCHEDULED_AUTHORIZATION', r)
    r = upload('TRANSPORT_AUTHORIZATION', 'D1-x', far)
    check('authorization without type rejected', r[0] == 422, r)
    docs = []
    for ty, n, v, bid, at in [('TRANSPORT_AUTHORIZATION', 'D1-2026-1', far, None, 'D1'), ('TAX_CERTIFICATE', demo_tax.demo_vkn('bus-test-1'), None, None, None),
                              ('AGENCY_CONTRACT', 'AC-1', None, None, None),
                              ('VEHICLE_REGISTRATION', 'RU-1', far, bus, None), ('VEHICLE_CARD', 'TK-1', far, bus, None),
                              ('TRAFFIC_INSURANCE', 'TR-1', far, bus, None), ('SEAT_ACCIDENT_INSURANCE', 'KF-1', far, bus, None)]:
        s, b = upload(ty, n, v, bid, auth_type=at)
        docs.append(b['data']['id'] if s == 201 else None)
    check('7 documents uploaded PENDING', all(docs), docs)
    check('still no offers while PENDING', data(call('GET', q)) == [])
    check('admin lists pending bus documents', len([d for d in data(call('GET', '/api/admin/bus-documents?status=PENDING', token=admin)) or []
                                                    if d['document']['organizationId'] == oid]) == 7)
    check('admin file download works', call('GET', f'/api/admin/bus-documents/{docs[0]}/file', token=admin)[0] == 200)
    agency_doc = docs[2]
    for d in docs[:-1]:
        if d != agency_doc:
            call('POST', f'/api/admin/bus-documents/{d}/approve', token=admin)
    check('no offers while one bus document is PENDING', data(call('GET', q)) == [])
    check('admin approves last document', call('POST', f'/api/admin/bus-documents/{docs[-1]}/approve', token=admin)[0] == 200)
    st = data(call('GET', P + '/status', token=partner)) or {}
    check('section 2.2: without the agency contract the company is not sellable', st.get('sellable') is False
          and st.get('missingOrgDocuments') == ['AGENCY_CONTRACT'] and data(call('GET', q)) == [], st)
    call('POST', f'/api/admin/bus-documents/{agency_doc}/approve', token=admin)

    offers = data(call('GET', q)) or []
    check('offer appears: 40 seats, price 500, companyName', len(offers) == 1 and offers[0]['availableSeats'] == 40
          and float(offers[0]['price']) == 500 and offers[0]['fromSeq'] == 0 and offers[0]['toSeq'] == 2, offers)
    mid = data(call('GET', f'/api/bus-trips?fromCity={ca}&toCity={cb}&date={day}')) or []
    check('intermediate pair offered at its own fare', len(mid) == 1 and float(mid[0]['price']) == 300, mid)
    check('reverse direction not offered', data(call('GET', f'/api/bus-trips?fromCity={cc}&toCity={ca}&date={day}')) == [])
    sm = data(call('GET', f'/api/bus-trips/{trip}/seats?fromSeq=0&toSeq=2')) or {}
    check('seat map has 40 free seats', len(sm.get('seats', [])) == 40 and all(x['available'] for x in sm['seats']), sm)
    sale = sm.get('saleInfo') or {}
    check('section 6.1: seat map carries carrier D1 number and the agent line', sale.get('carrierAuthorizationType') == 'D1'
          and sale.get('carrierAuthorizationNumber') == 'D1-2026-1' and sale.get('agentTradeName') and sale.get('agentMersisNumber'), sale)
    check('section 4: default company rule = no mixed neighbours', sm.get('allowMixedGenderNeighbours') is False, sm.get('allowMixedGenderNeighbours'))

    # section 3: contact + KVKK consent required, identity rules enforced on the hold
    r = hold(trip, 0, 2, [pax(35)], contact=dict(CONTACT, kvkkConsent=False))
    check('hold without KVKK consent rejected (KVKK_CONSENT_REQUIRED)', r[0] == 422 and err(r) == 'KVKK_CONSENT_REQUIRED', r)
    r = hold(trip, 0, 2, [pax(35)], contact=dict(CONTACT, contactEmail='yok'))
    check('hold with a bad contact e-mail rejected (INVALID_CONTACT)', r[0] == 422 and err(r) == 'INVALID_CONTACT', r)
    r = hold(trip, 0, 2, [dict(pax(35), identityNumber=tckn(35)[:10] + str((int(tckn(35)[10]) + 1) % 10))])
    check('hold with a broken TCKN checksum rejected', r[0] in (400, 422) and err(r) == 'INVALID_IDENTITY', r)
    r = hold(trip, 0, 2, [{'seatNo': 35, 'name': 'John Doe', 'gender': 'MALE', 'identityType': 'PASSPORT', 'identityNumber': 'AB123456',
                           'birthDate': ADULT_BIRTH}])
    check('passport without nationality rejected', r[0] in (400, 422) and err(r) == 'INVALID_IDENTITY', r)
    r = hold(trip, 0, 2, [{'seatNo': 35, 'name': 'John Doe', 'gender': 'MALE', 'identityType': 'PASSPORT', 'identityNumber': 'AB123456',
                           'nationality': 'DE', 'disabled': True, 'birthDate': ADULT_BIRTH}])
    check('passport with nationality and disability flag accepted', r[0] == 200, r)

    # parallel holds on one seat through the real service + Postgres
    def attempt(i):
        return hold(trip, 0, 2, [pax(7)], key=f'par-{tag}-{i}')
    with concurrent.futures.ThreadPoolExecutor(PARALLEL) as ex:
        res = list(ex.map(attempt, range(PARALLEL)))
    ok = [r for r in res if r[0] == 200]
    taken = [r for r in res if r[0] == 409 and err(r) == 'SEAT_TAKEN']
    check(f'{PARALLEL} parallel holds on seat 7: exactly 1 success', len(ok) == 1 and len(taken) == PARALLEL - 1,
          [r[0] for r in res])
    held = data(ok[0])
    check('hold priced from fare, seat 7, city names', float(held['totalAmount']) == 500 and held['seatNos'] == [7]
          and held['fromCity'] == ca and held['toCity'] == cc and held['status'] == 'HELD', held)
    n_tickets = psql('bus_db', f"SELECT count(*) FROM tickets WHERE trip_id = '{trip}' AND seat_no = 7")
    check('DB holds exactly one ticket for seat 7', n_tickets == '1', n_tickets)

    # idempotency (parallel, same key)
    with concurrent.futures.ThreadPoolExecutor(6) as ex:
        same = list(ex.map(lambda _: hold(trip, 0, 2, [pax(9, 'FEMALE')], key=f'same-{tag}'), range(6)))
    ids = {data(r)['holdId'] for r in same if r[0] == 200}
    check('same idempotency key (parallel) -> one hold', len(ids) == 1 and all(r[0] == 200 for r in same), [r[0] for r in same])

    # segments, gender
    r = hold(trip, 0, 1, [pax(7)])
    check('seat 7 taken on overlapping sub-segment', r[0] == 409 and err(r) == 'SEAT_TAKEN', r)
    r = hold(trip, 0, 2, [pax(10, 'MALE')])
    check('gender rule: male next to female seat 9 rejected', r[0] == 422 and err(r) == 'SEAT_GENDER_CONFLICT', r)
    r = hold(trip, 0, 2, [pax(10, 'FEMALE')])
    check('female next to female allowed', r[0] == 200, r)
    r1 = hold(trip, 0, 1, [pax(20)])
    r2 = hold(trip, 1, 2, [pax(20)])
    check('seat reusable on the next segment (0-1 then 1-2)', r1[0] == 200 and r2[0] == 200, (r1[0], r2[0]))
    sm = data(call('GET', f'/api/bus-trips/{trip}/seats?fromSeq=1&toSeq=2')) or {}
    check('seat map reflects holds', next(x for x in sm['seats'] if x['seatNo'] == 7)['available'] is False
          and next(x for x in sm['seats'] if x['seatNo'] == 1)['available'] is True, '')
    check('invalid seat / bad segment -> 422', hold(trip, 0, 2, [pax(41)])[0] == 422 and hold(trip, 2, 1, [pax(1)])[0] == 422)
    check('internal API needs token', call('POST', '/internal/bus-holds', {}, base=BUS)[0] == 401)

    # confirm / release
    hid = held['holdId']
    c = call('POST', f'/internal/bus-holds/{hid}/confirm', base=BUS, headers=service_token.headers('package-booking-service', 'bus-service'))
    check('confirm HELD -> CONFIRMED', c[0] == 200 and data(c)['status'] == 'CONFIRMED', c)
    bk = data(call('GET', P + '/bookings', token=partner)) or []
    if isinstance(bk, dict):  # the partner list is a page since 01.01.2027 ({items, page, size, total})
        bk = bk.get('items') or []
    check('partner sees confirmed booking with passenger', len(bk) == 1 and bk[0]['tickets'][0]['seatNo'] == 7, bk)
    check('section 3.3: partner booking list masks the identity', bk and (bk[0]['tickets'][0].get('identityNumber') or '').startswith('*')
          and bk[0]['tickets'][0]['identityNumber'].endswith(tckn(7)[-4:]), bk and bk[0]['tickets'][0].get('identityNumber'))
    a = call('POST', f'/internal/bus-holds/{hid}/release', base=BUS, headers=service_token.headers('package-booking-service', 'bus-service'))
    b2 = call('POST', f'/internal/bus-holds/{hid}/release', base=BUS, headers=service_token.headers('package-booking-service', 'bus-service'))
    check('release CONFIRMED -> CANCELLED, idempotent', a[0] == 200 and b2[0] == 200 and data(b2)['status'] == 'CANCELLED')
    check('seat 7 free again after release', hold(trip, 0, 2, [pax(7)])[0] == 200)
    r = hold(trip, 0, 2, [pax(33)], user=partner_id, key=f'mine-{tag}')
    mine = data(call('GET', '/api/bus-bookings/me', token=partner)) or []
    if isinstance(mine, dict):
        mine = mine.get('items') or []
    check('customer lists own booking', r[0] == 200 and any(m['id'] == data(r)['holdId'] for m in mine), mine)


    # ---- order level: order -> pay -> voucher window -> partner redeem ----
    cust_email = f'bus-cust-{uuid.uuid4().hex[:10]}@example.test'
    cust_pw = 'Bc1' + secrets.token_urlsafe(16)
    emails.append(cust_email)
    if call('POST', '/api/auth/register', {'firstName': 'Yolcu', 'lastName': 'Test', 'email': cust_email, 'password': cust_pw})[0] not in (200, 201):
        sys.exit('customer register failed')
    psql('auth_db', f"UPDATE users SET email_verified = true WHERE email = '{cust_email}'")
    time.sleep(13)
    cust = login(cust_email, cust_pw)
    s, _ = call('POST', '/api/admin/commission-rates', {'vertical': 'BUS', 'supplierOrganizationId': oid, 'rate': 0.08}, admin)
    check('BUS commission rate created', s in (200, 201), s)

    def passengers(*seats):
        return [{'seatNo': n, 'name': 'Yolcu ' + str(n), 'gender': g, 'identityType': 'TCKN', 'identityNumber': tckn(n),
                 'birthDate': ADULT_BIRTH} for n, g in seats]
    body = dict({'tripId': trip, 'fromSeq': 0, 'toSeq': 2, 'passengers': passengers((21, 'MALE'), (22, 'FEMALE'))}, **CONTACT)
    s, r = call('POST', '/api/orders/bus', dict(body, kvkkConsent=False), cust)
    check('order without KVKK consent rejected (KVKK_CONSENT_REQUIRED)', s == 422 and err((s, r)) == 'KVKK_CONSENT_REQUIRED', (s, r))
    s, r = call('POST', '/api/orders/bus', dict(body, passengers=[{'seatNo': 23, 'name': 'John Doe', 'gender': 'MALE',
                                                                   'identityType': 'PASSPORT', 'identityNumber': 'AB123456',
                                                                   'birthDate': ADULT_BIRTH}]), cust)
    check('order with a passport and no nationality is 400 INVALID_IDENTITY', s == 400 and err((s, r)) == 'INVALID_IDENTITY', (s, r))
    s, r = call('POST', '/api/orders/bus', body, cust)
    first_s, first_r = s, r
    order = data((first_s, first_r)) or {}
    check('customer bus order 201', first_s == 201, (first_s, first_r))
    if order.get('id'):
        order_ids.append(order['id'])
    bad = [dict(x, identityNumber=x['identityNumber'][:10] + str((int(x['identityNumber'][10]) + 1) % 10)) for x in passengers((23, 'MALE'))]
    s, r = call('POST', '/api/orders/bus', dict(body, passengers=bad), cust)
    check('bus order with invalid TCKN checksum is 400 INVALID_IDENTITY', s == 400 and err((s, r)) == 'INVALID_IDENTITY', (s, r))
    twice = [dict(x, seatNo=n) for n, x in ((23, passengers((23, 'MALE'))[0]), (24, passengers((23, 'MALE'))[0]))]
    s, r = call('POST', '/api/orders/bus', dict(body, passengers=twice), cust)
    check('bus order with the same identity twice is 400 DUPLICATE_IDENTITY', s == 400 and err((s, r)) == 'DUPLICATE_IDENTITY', (s, r))
    item = (order.get('items') or [{}])[0]
    check('order PENDING, BUS item, total 1000 from the hold', order.get('status') == 'PENDING' and item.get('vertical') == 'BUS'
          and float(order.get('totalAmount', 0)) == 1000 and float(item.get('unitAmount', 0)) == 1000, order)
    check('description has route and seats', f'{ca} - {cc}' in item.get('description', '') and 'koltuk 21, 22' in item.get('description', ''), item.get('description'))
    check('description names the boarding terminal', f', biniş {ca} Otogar' in item.get('description', ''), item.get('description'))
    s, r = call('POST', '/api/orders/bus', body, admin)
    check('admin order 403 ADMIN_CANNOT_PURCHASE', s == 403 and err((s, r)) == 'ADMIN_CANNOT_PURCHASE', (s, r))
    s, r = call('POST', '/api/orders/bus', dict(body, passengers=passengers((22, 'MALE'))), partner)
    check('second buyer on a held seat gets 409 SEAT_TAKEN', s == 409 and err((s, r)) == 'SEAT_TAKEN', (s, r))
    s, r = call('POST', '/api/orders/bus', dict(body, passengers=passengers((8, 'FEMALE'))), partner)
    check('gender rule via order: female next to male seat 7 is 422', s == 422 and err((s, r)) == 'SEAT_GENDER_CONFLICT', (s, r))

    if not order.get('id'):
        sys.exit('customer bus order failed, cannot continue')
    oid_order = order['id']
    s, r = call('POST', f'/api/payments/orders/{oid_order}/intent', None, cust)
    check('payment intent created', s in (200, 201), s)
    intent = data((s, r))
    check('intent amount equals order total', float(intent['amount']) == 1000, intent)
    s, r = call('POST', f"/api/payments/intents/{intent['id']}/confirm", {'paymentToken': 'TEST_OK'}, cust)
    check('payment confirmed', s == 200 and data((s, r)).get('status') == 'AUTHORIZED', (s, r))
    check('order CONFIRMED', data(call('GET', f'/api/orders/{oid_order}', token=cust)).get('status') == 'CONFIRMED')
    mine_b = data(call('GET', '/api/bus-bookings/me', token=cust)) or []
    if isinstance(mine_b, dict):
        mine_b = mine_b.get('items') or []
    check('booking CONFIRMED with 2 tickets', len(mine_b) == 1 and mine_b[0]['status'] == 'CONFIRMED' and len(mine_b[0]['tickets']) == 2, mine_b)
    check('seats 21/22 taken after payment', hold(trip, 0, 2, [pax(21)])[0] == 409)

    # section 6.2: the carrier address saved in the company's bus settings is printed on the e-ticket, absent when empty
    if mine_b:
        prev = data(call('GET', f'{P}/settings', token=partner)) or {}
        addr = 'Otogar Mah. Peron 12, Esenler, İstanbul'
        call('PUT', f'{P}/settings', {'allowMixedGenderNeighbours': prev.get('allowMixedGenderNeighbours', False), 'address': ''}, partner)
        et = data(call('GET', f"/api/bus-bookings/{mine_b[0]['id']}/e-ticket", token=cust)) or {}
        check('6.2 e-ticket without a saved carrier address has no carrierAddress', et.get('sale') is not None
              and not (et.get('sale') or {}).get('carrierAddress'), et.get('sale'))
        call('PUT', f'{P}/settings', {'allowMixedGenderNeighbours': prev.get('allowMixedGenderNeighbours', False), 'address': addr}, partner)
        et = data(call('GET', f"/api/bus-bookings/{mine_b[0]['id']}/e-ticket", token=cust)) or {}
        check('6.2 e-ticket shows the carrier address from the bus settings', (et.get('sale') or {}).get('carrierAddress') == addr, et.get('sale'))
        call('PUT', f'{P}/settings', {'allowMixedGenderNeighbours': prev.get('allowMixedGenderNeighbours', False),
                                      'address': prev.get('address') or ''}, partner)  # null would mean unchanged
    esc = psql('payment_db', f"SELECT vertical||'|'||gross_amount||'|'||commission_rate||'|'||commission_amount||'|'||(supplier_amount + withholding_tax_amount)||'|'||status FROM escrow_items WHERE order_id='{oid_order}'")
    # IYZICO-CONTRACT.md 9.1: supplier_amount is net of the stopaj; supplier + stopaj is the 920.00 share
    check('escrow BUS HELD, 8% commission 80.00 / 920.00', esc.startswith('BUS|1000') and esc.endswith('|HELD') and '|80.00|920.00|' in esc, esc)

    # section 3.3 + 7: customer and partner lists masked, carrier manifest full, own trips only
    cust_ids = [t.get('identityNumber') for t in mine_b[0]['tickets']] if mine_b else []
    check('customer booking masks identities', cust_ids and all((i or '').startswith('*') for i in cust_ids), cust_ids)
    man = data(call('GET', f'{P}/trips/{trip}/manifest', token=partner)) or {}
    rows = {x['seatNo']: x for x in man.get('rows', [])}
    check('manifest lists sold seats with full TCKN, contact and status', 21 in rows and rows[21]['identityNumber'] == tckn(21)
          and rows[21]['contactPhone'] == CONTACT['contactPhone'] and rows[21]['status'] == 'CONFIRMED'
          and rows[21]['boardingStop'] and rows[21]['bookedAt'], rows.get(21))
    check('manifest has no unpaid holds', 33 not in rows and 9 not in rows, sorted(rows))
    check('manifest needs BUS_MANAGE (customer 403)', call('GET', f'{P}/trips/{trip}/manifest', token=cust)[0] == 403)
    s, b = call('POST', '/api/organizations', {'name': 'Bus Other ' + uuid.uuid4().hex[:5], 'businessType': 'BUS', 'legalType': 'COMPANY'}, partner)
    other = b['data']['id'] if s in (200, 201) else None
    if other:
        created_orgs.append(other)
        call('POST', f'/api/admin/organizations/{other}/approve', token=admin)
    r = call('GET', f'/api/bus-partner/organizations/{other}/trips/{trip}/manifest', token=partner)
    check("another company's manifest of this trip is 403/404", r[0] in (403, 404), r[0])

    vouchers = data(call('GET', f'/api/orders/{oid_order}/vouchers', token=cust)) or []
    check('one voucher for the bus item', len(vouchers) == 1, vouchers)
    vid = vouchers[0]['voucherId']
    boarding = datetime.datetime.combine(day, datetime.time(22, 0), tzinfo=datetime.timezone(datetime.timedelta(hours=3)))
    vf = psql('package_booking_db', f"SELECT extract(epoch from valid_from)::bigint FROM vouchers WHERE id='{vid}'")
    vu = psql('package_booking_db', f"SELECT extract(epoch from valid_until)::bigint FROM vouchers WHERE id='{vid}'")
    check('voucher window = boarding - 2h .. boarding + 1h', vf and vu and int(vf) == int(boarding.timestamp()) - 7200
          and int(vu) == int(boarding.timestamp()) + 3600, (vf, vu, int(boarding.timestamp())))
    code = (vouchers[0].get('payload') or '').split(':')[-1]
    payload = f'WAYLO1:{vid}:{code}'
    R = f'/api/partner/organizations/{oid}/vouchers/redeem'
    s, r = call('POST', R, {'payload': payload}, partner)
    check('redeem before the window rejected (NOT_YET_VALID)', s in (409, 422) and 'NOT_YET_VALID' in (err((s, r)) or ''), (s, r))
    psql('package_booking_db', f"UPDATE vouchers SET valid_from = now() - interval '1 hour', valid_until = now() + interval '1 hour' WHERE id='{vid}'")
    s, r = call('POST', R, {'payload': payload}, partner)
    check('partner redeem releases the escrow', s == 200 and data((s, r)).get('amountReleased') is not None, (s, r))
    esc2 = psql('payment_db', f"SELECT status FROM escrow_items WHERE order_id='{oid_order}'")
    check('escrow RELEASED after boarding scan', esc2 == 'RELEASED', esc2)
    check('second scan rejected (409)', call('POST', R, {'payload': payload}, partner)[0] == 409)
    short = vouchers[0].get('shortCode') or ''
    s, r = call('POST', R, {'payload': short}, partner)
    check('D140 the short code finds the same boarded ticket: ALREADY_REDEEMED', len(short) == 8 and s == 409
          and 'ALREADY_REDEEMED' in (err((s, r)) or ''), (short, s, r))

    # cancel before payment releases the seats
    s, r = call('POST', '/api/orders/bus', dict(body, passengers=passengers((30, 'MALE'))), cust)
    o2 = data((s, r)) or {}
    if o2.get('id'):
        order_ids.append(o2['id'])
    check('second order PENDING', s == 201, (s, r))
    check('seat 30 held by the pending order', hold(trip, 0, 2, [pax(30)])[0] == 409)
    s, r = call('POST', f"/api/orders/{o2['id']}/cancel", None, cust)
    check('cancel order', s == 200 and data((s, r))['status'] == 'CANCELLED', (s, r))
    check('seat 30 free again after cancel', hold(trip, 0, 2, [pax(30)])[0] == 200)

    # ---- section 5: 12 h full refund, open ticket, company trip cancel (fixture trips 30 h and 6 h ahead) ----
    ist = datetime.timezone(datetime.timedelta(hours=3))
    fmt = lambda dt: dt.strftime('%Y-%m-%dT%H:%M:00')

    def trip_at(hours_ahead, path=P, bus_id=bus, price=500):
        start = (datetime.datetime.now(ist) + datetime.timedelta(hours=hours_ahead)).replace(second=0, microsecond=0)
        end = start + datetime.timedelta(hours=3)
        req = {'busId': bus_id, 'code': 'F' + uuid.uuid4().hex[:6], 'currency': 'TRY',
               'stops': [{'terminalId': term[ca], 'arrivalAt': fmt(start), 'departureAt': fmt(start)},
                         {'terminalId': term[cc], 'arrivalAt': fmt(end), 'departureAt': fmt(end)}],
               'fares': [{'fromSeq': 0, 'toSeq': 1, 'price': price}]}
        s, b = call('POST', path + '/trips', req, partner)
        return b['data']['id'] if s == 201 else None

    def buy(trip_id, seats, token=None, promo=None, pay=True):
        req = dict({'tripId': trip_id, 'fromSeq': 0, 'toSeq': 1, 'passengers': passengers(*seats)}, **CONTACT)
        if promo:
            req['promoCode'] = promo
        s, r = call('POST', '/api/orders/bus', req, token or cust)
        o = data((s, r)) or {}
        if not o.get('id'):
            return None, (s, r)
        order_ids.append(o['id'])
        if pay:
            s, r = call('POST', f"/api/payments/orders/{o['id']}/intent", None, token or cust)
            intent_id = (data((s, r)) or {}).get('id')
            call('POST', f'/api/payments/intents/{intent_id}/confirm', {'paymentToken': 'TEST_OK'}, token or cust)
        return o['id'], data(call('GET', f"/api/orders/{o['id']}", token=token or cust)) or {}

    def escrow_of(order_id):
        return psql('payment_db', f"SELECT status||'|'||coalesce(settlement_reason,'') FROM escrow_items WHERE order_id='{order_id}'")

    t30, t6 = trip_at(30), trip_at(6)
    check('fixture trips 30 h and 6 h ahead created', t30 and t6, (t30, t6))

    o30, od = buy(t30, [(11, 'MALE')])
    check('30 h trip order paid', od.get('status') == 'CONFIRMED', od)
    pv = data(call('GET', f'/api/orders/{o30}/cancellation-preview', token=cust)) or {}
    check('5.1 preview > 12 h: full refund', pv.get('cancellable') and float(pv.get('totalRefund', 0)) == 500
          and [i.get('outcome') for i in pv.get('items', [])] == ['REFUND'], pv)
    s, r = call('POST', f'/api/orders/{o30}/cancel', None, cust)
    it = ((data((s, r)) or {}).get('items') or [{}])[0]
    check('5.1 cancel > 12 h: REFUND 500, escrow REFUNDED', s == 200 and it.get('cancelOutcome') == 'REFUND'
          and float(it.get('refundAmount') or 0) == 500 and escrow_of(o30).startswith('REFUNDED'), (s, it, escrow_of(o30)))

    o6, od = buy(t6, [(12, 'MALE')])
    check('6 h trip order paid', od.get('status') == 'CONFIRMED', od)
    pv = data(call('GET', f'/api/orders/{o6}/cancellation-preview', token=cust)) or {}
    check('5.2 preview < 12 h: open ticket, no money back', pv.get('cancellable') and float(pv.get('totalRefund', 1)) == 0
          and [i.get('outcome') for i in pv.get('items', [])] == ['OPEN_TICKET'], pv)
    s, r = call('POST', f'/api/orders/{o6}/cancel', None, cust)
    coupon_orders.append(o6)
    it = ((data((s, r)) or {}).get('items') or [{}])[0]
    code = it.get('openTicketCode')
    check('5.2 cancel < 12 h: OPEN_TICKET with a coupon code', s == 200 and it.get('cancelOutcome') == 'OPEN_TICKET' and code, (s, it))
    check('5.2 escrow released to the platform (CANCEL_OPEN_TICKET)', escrow_of(o6) == 'RELEASED|CANCEL_OPEN_TICKET', escrow_of(o6))
    led = psql('payment_db', f"SELECT coalesce(sum(credit_amount),0) FROM ledger_entries WHERE order_id='{o6}' AND account='OPEN_TICKET_LIABILITY'")
    sup = psql('payment_db', f"SELECT coalesce(sum(credit_amount),0) FROM ledger_entries WHERE order_id='{o6}' AND account='SUPPLIER_PAYABLE'")
    check('5.2 ledger: 500 open-ticket liability, nothing to the supplier', led and float(led) == 500 and float(sup or 0) == 0, (led, sup))
    r_me = call('GET', '/api/open-tickets/me', token=cust)
    mine_t = (r_me[1] if isinstance(r_me[1], list) else data(r_me)) or []
    tk = next((x for x in mine_t if x.get('code') == code), {})
    until = datetime.datetime.fromisoformat(tk['validUntil']) if tk.get('validUntil') else None
    check('5.2 coupon: personal, worth the amount paid, 6 months, unused', float(tk.get('amount') or 0) == 500 and tk.get('used') is False
          and until and 178 <= (until - datetime.datetime.now()).days <= 185, tk)
    r_other = call('GET', '/api/open-tickets/me', token=partner)
    check('5.2 coupon not listed for another user', all(x.get('code') != code for x in (r_other[1] if isinstance(r_other[1], list) else data(r_other)) or []))
    m6 = {x['seatNo']: x for x in (data(call('GET', f'{P}/trips/{t6}/manifest', token=partner)) or {}).get('rows', [])}
    check('manifest shows the cancellation at once', m6.get(12, {}).get('status') == 'CANCELLED', (m6.get(12), sorted(m6.items())[:6]))
    check('seat 12 free again on the 6 h trip', hold(t6, 0, 1, [pax(12)])[0] == 200)

    # the coupon at another bus company: own docs, own bus, trip at 800 -> customer pays 300
    O = f'/api/bus-partner/organizations/{other}'
    s, b = call('POST', O + '/buses', {'plateNumber': '06 tst ' + str(secrets.randbelow(900) + 100), 'brand': 'Neoplan',
                                       'model': 'Tourliner', 'year': 2022, 'layout': 'TWO_PLUS_ONE', 'rowCount': 10}, partner)
    bus2 = b['data']['id'] if s == 201 else None
    odocs = []
    for ty, n, v, bid, at in [('TRANSPORT_AUTHORIZATION', 'B1-2026-9', far, None, 'B1'), ('TAX_CERTIFICATE', demo_tax.demo_vkn('bus-test-9'), None, None, None),
                              ('AGENCY_CONTRACT', 'AC-9', None, None, None), ('VEHICLE_REGISTRATION', 'RU-9', far, bus2, None),
                              ('VEHICLE_CARD', 'TK-9', far, bus2, None), ('TRAFFIC_INSURANCE', 'TR-9', far, bus2, None),
                              ('SEAT_ACCIDENT_INSURANCE', 'KF-9', far, bus2, None)]:
        s, b = upload(ty, n, v, bid, auth_type=at, path=O)
        odocs.append(b['data']['id'] if s == 201 else None)
    for d in odocs:
        call('POST', f'/api/admin/bus-documents/{d}/approve', token=admin)
    call('POST', '/api/admin/commission-rates', {'vertical': 'BUS', 'supplierOrganizationId': other, 'rate': 0.08}, admin)
    t_other = trip_at(24 * 9, path=O, bus_id=bus2, price=800)
    check('second company sellable (B1) with a trip', all(odocs) and t_other
          and (data(call('GET', O + '/status', token=partner)) or {}).get('sellable') is True, (odocs, t_other))
    s, r = call('POST', '/api/orders/bus', dict({'tripId': t_other, 'fromSeq': 0, 'toSeq': 1, 'passengers': passengers((4, 'MALE')),
                                                 'promoCode': code}, **CONTACT), partner)
    if (data((s, r)) or {}).get('id'):
        order_ids.append(data((s, r))['id'])
    check('5.2 coupon is personal: another customer is refused', s != 201 and err((s, r)) == 'PROMO_CODE_INVALID', (s, r))
    oc, od = buy(t_other, [(5, 'MALE')], promo=code, pay=False)
    check('5.2 coupon used at another bus company: 800 - 500 = 300 to pay', od.get('status') == 'PENDING'
          and float(od.get('totalAmount') or 0) == 300, od)
    oc2, r2 = buy(t_other, [(6, 'MALE')], promo=code, pay=False)
    check('5.2 coupon is single use', oc2 is None, r2)

    # ---- section 10.2: coupon money paths (0 TL order, liability on use, points + coupon, expiry job) ----
    def ledger_sum(order_id, account):
        v = psql('payment_db', f"SELECT coalesce(sum(credit_amount - debit_amount),0) FROM ledger_entries WHERE order_id='{order_id}' AND account='{account}'")
        return float(v or 0)

    def late_coupon(seat):
        o, _od = buy(t6, [(seat, 'MALE')])
        r_c = call('POST', f'/api/orders/{o}/cancel', None, cust) if o else (0, {})
        coupon_orders.append(o)
        code = (((data(r_c) or {}).get('items') or [{}])[0]).get('openTicketCode')
        if not code:
            print(f'  !! late_coupon(seat {seat}): order {o}, buy {_od if not o else "ok"}, cancel {r_c[0]} {str(r_c[1])[:300]}')
        return o, code

    PAY = 'http://localhost:8087'
    internal = lambda: service_token.headers('package-booking-service', 'payment-service')
    src_a, code_a = late_coupon(16)
    t400 = trip_at(24 * 10, path=O, bus_id=bus2, price=400)
    check('10.2 fixture: 500 TL coupon and a 400 TL trip', code_a and t400 and ledger_sum(src_a, 'OPEN_TICKET_LIABILITY') == 500, (code_a, t400))
    oz, od = buy(t400, [(7, 'MALE')], promo=code_a, pay=False)
    check('10.2a coupon worth more than the ticket: order total 0', od.get('status') == 'PENDING' and float(od.get('totalAmount', -1)) == 0, od)
    s, r = call('POST', f'/api/payments/orders/{oz}/intent', None, cust)
    zi = data((s, r)) or {}
    check('10.2a intent of 0 TL accepted', s in (200, 201) and float(zi.get('amount', -1)) == 0, (s, r))
    s, r = call('POST', f"/api/payments/intents/{zi.get('id')}/confirm", {'paymentToken': 'TEST_OK'}, cust)
    od = data(call('GET', f'/api/orders/{oz}', token=cust)) or {}
    ppid = psql('payment_db', f"SELECT coalesce(provider_payment_id,'') FROM payment_intents WHERE order_id='{oz}'")
    check('10.2a 0 TL order CONFIRMED without a PSP call (ZERO- payment id)', s == 200 and od.get('status') == 'CONFIRMED'
          and ppid.startswith('ZERO-'), (s, od.get('status'), ppid))
    esc_z = psql('payment_db', f"SELECT charged_amount||'|'||discount_funded_by||'|'||coalesce(open_ticket_source_order_id::text,'') FROM escrow_items WHERE order_id='{oz}'")
    check('10.2a escrow: 0 charged, PLATFORM discount, coupon source recorded', esc_z == f'0.00|PLATFORM|{src_a}', esc_z)
    zitem = (od.get('items') or [{}])[0].get('id')
    rel = call('POST', f'/internal/escrow-items/{zitem}/release', base=PAY, headers=internal())
    check('10.2b settling the ticket bought with the coupon', rel[0] == 200, rel)
    check('10.2b coupon liability cleared, 100 TL unused remainder booked as income',
          ledger_sum(src_a, 'OPEN_TICKET_LIABILITY') == 0 and ledger_sum(src_a, 'OPEN_TICKET_INCOME') == 100,
          (ledger_sum(src_a, 'OPEN_TICKET_LIABILITY'), ledger_sum(src_a, 'OPEN_TICKET_INCOME')))
    call('POST', f'/internal/escrow-items/{zitem}/release', base=PAY, headers=internal())
    check('10.2b second release books nothing twice', ledger_sum(src_a, 'OPEN_TICKET_INCOME') == 100
          and ledger_sum(src_a, 'OPEN_TICKET_LIABILITY') == 0, ledger_sum(src_a, 'OPEN_TICKET_INCOME'))
    bal = lambda: psql('payment_db', f"SELECT coalesce(sum(debit_amount) - sum(credit_amount),0) FROM ledger_entries WHERE order_id IN ('{src_a}','{oz}')")
    check('10.2 ledger balanced for the coupon and the 0 TL order (debits = credits)', float(bal() or 1) == 0, bal())

    # points + coupon (LOYALTY-CONTRACT 3: points pay at most half of what is left, so they never take an item to 0)
    cust_id = jwt_sub(cust)
    # earning is on: settled tickets earlier in this run earned points, so the 10.2c checks are deltas from here
    pts0 = (data(call('GET', '/api/customers/me/loyalty', token=cust)) or {}).get('points', 0)
    call('POST', f'/api/customers/{cust_id}/loyalty/adjustments', {'points': 5000, 'reason': 'test-bus 10.2', 'requestKey': f'bus-{cust_id}'}, admin)
    src_b, code_b = late_coupon(17)
    bus_item = lambda trip_id, seat: dict({'vertical': 'BUS', 'tripId': trip_id, 'fromSeq': 0, 'toSeq': 1,
                                           'passengers': passengers((seat, 'MALE'))}, **CONTACT)
    s, r = call('POST', '/api/orders/package', {'items': [bus_item(t400, 8)], 'promoCode': code_b, 'loyaltyPoints': 100}, cust)
    if (data((s, r)) or {}).get('id'):
        order_ids.append(data((s, r))['id'])
    check('10.2c points on a ticket the coupon already covers: LOYALTY_CAP', s == 422 and err((s, r)) == 'LOYALTY_CAP', (s, r))
    me = data(call('GET', '/api/customers/me/loyalty', token=cust)) or {}
    check('10.2c rejected order holds no points', me.get('points') == pts0 + 5000 and me.get('heldPoints') == 0, (pts0, me))
    t600 = trip_at(24 * 11, path=O, bus_id=bus2, price=600)
    s, r = call('POST', '/api/orders/package', {'items': [bus_item(t600, 9)], 'promoCode': code_b, 'loyaltyPoints': 5000}, cust)
    op = data((s, r)) or {}
    if op.get('id'):
        order_ids.append(op['id'])
    pit = (op.get('items') or [{}])[0]
    check('10.2c coupon still usable after the rejected try; 600 - 500 coupon - 50 points = 50 TL', s == 201
          and float(op.get('totalAmount', -1)) == 50 and pit.get('loyaltyPoints') == 5000 and pit.get('discountFundedBy') == 'PLATFORM', (s, op))
    if op.get('id'):
        s, r = call('POST', f"/api/payments/orders/{op['id']}/intent", None, cust)
        s, r = call('POST', f"/api/payments/intents/{(data((s, r)) or {}).get('id')}/confirm", {'paymentToken': 'TEST_OK'}, cust)
        me = data(call('GET', '/api/customers/me/loyalty', token=cust)) or {}
        check('10.2c paid: the 5000 points committed (0 held)', s == 200 and me.get('points') == pts0 and me.get('heldPoints') == 0, (s, pts0, me))
        rel = call('POST', f"/internal/escrow-items/{pit.get('id')}/release", base=PAY, headers=internal())
        check('10.2c settled: coupon fully used, liability 0, no income', rel[0] == 200 and ledger_sum(src_b, 'OPEN_TICKET_LIABILITY') == 0
              and ledger_sum(src_b, 'OPEN_TICKET_INCOME') == 0, (rel[0], ledger_sum(src_b, 'OPEN_TICKET_LIABILITY'), ledger_sum(src_b, 'OPEN_TICKET_INCOME')))

    # daily expiry job (needs scripts/docker-compose.bus-test.yml on payment-service for the trigger route)
    src_c, code_c = late_coupon(18)
    psql('pricing_db', f"UPDATE promo_codes SET valid_until = now() - interval '1 day' WHERE code = '{code_c}'")
    run1 = call('POST', '/internal/open-tickets/expiry-run', base=PAY, headers=internal())
    if run1[0] == 404:
        print('  !! expiry trigger missing: start payment-service with -f scripts/docker-compose.bus-test.yml')
    check('10.2d expiry job moves the expired coupon to income', run1[0] == 200 and ledger_sum(src_c, 'OPEN_TICKET_LIABILITY') == 0
          and ledger_sum(src_c, 'OPEN_TICKET_INCOME') == 500, (run1[0], ledger_sum(src_c, 'OPEN_TICKET_INCOME')))
    run2 = call('POST', '/internal/open-tickets/expiry-run', base=PAY, headers=internal())
    check('10.2d second run books nothing (idempotent)', run2[0] == 200 and ledger_sum(src_c, 'OPEN_TICKET_INCOME') == 500, run2)
    check('10.2d used coupons untouched by the job', ledger_sum(src_a, 'OPEN_TICKET_INCOME') == 100 and ledger_sum(src_b, 'OPEN_TICKET_INCOME') == 0)
    s, r = call('POST', '/api/orders/bus', dict({'tripId': t400, 'fromSeq': 0, 'toSeq': 1, 'passengers': passengers((10, 'MALE')),
                                                 'promoCode': code_c}, **CONTACT), cust)
    if (data((s, r)) or {}).get('id'):
        order_ids.append(data((s, r))['id'])
    check('10.2d expired coupon cannot be used', s != 201, (s, r))

    # 5.4: the company cancels a trip with sold tickets
    o_cc, od = buy(t30, [(13, 'MALE'), (14, 'MALE')])
    check('30 h trip second order paid (2 seats)', od.get('status') == 'CONFIRMED', od)
    r = call('POST', f'{P}/trips/{t30}/cancel', None, partner)
    check('5.4 trip with sold tickets needs a reason (CANCEL_REASON_REQUIRED)', r[0] == 422 and err(r) == 'CANCEL_REASON_REQUIRED', r)
    r = call('POST', f'{P}/trips/{t30}/cancel', {'reason': 'Araç arızası'}, partner)
    check('5.4 trip cancelled with a reason', r[0] == 200 and (data(r) or {}).get('status') == 'CANCELLED', r)
    od = data(call('GET', f'/api/orders/{o_cc}', token=cust)) or {}
    check('5.4 every ticket refunded in full, order CANCELLED', od.get('status') == 'CANCELLED'
          and all(i.get('cancelOutcome') == 'REFUND' and float(i.get('refundAmount') or 0) == 1000 for i in od.get('items', []))
          and escrow_of(o_cc).startswith('REFUNDED'), (od, escrow_of(o_cc)))
    m30 = {x['seatNo']: x['status'] for x in (data(call('GET', f'{P}/trips/{t30}/manifest', token=partner)) or {}).get('rows', [])}
    check('5.4 manifest shows the tickets cancelled', m30.get(13) == 'CANCELLED' and m30.get(14) == 'CANCELLED', m30)
    note = ''
    for _ in range(15):
        note = psql('notification_db', f"SELECT subject||'|'||body FROM notifications WHERE booking_id='{o_cc}' AND type='EMAIL' AND subject = 'Seferiniz iptal edildi' ORDER BY created_at DESC LIMIT 1")
        if note:
            break
        time.sleep(1)
    check('5.4 customer told: "{firma} ... seferini iptal etti, ödemeniz iade edildi."', note.startswith('Seferiniz iptal edildi|')
          and 'seferini iptal etti, ödemeniz iade edildi.' in note, note[:200])

    # sellability closes when a document expires, cancel with paid tickets blocked
    psql('bus_db', f"UPDATE documents SET valid_until = '{past}' WHERE type = 'SEAT_ACCIDENT_INSURANCE' AND organization_id = '{oid}'")
    # the other company's 10.2 fixture trips run on the same day and route, so only this company's trip must be gone
    check('expired insurance closes the offer', all((x.get('tripId') or x.get('id')) != trip for x in (data(call('GET', q)) or [])),
          data(call('GET', q)))
    r = hold(trip, 0, 2, [pax(40)])
    check('expired insurance blocks holds (PARTNER_NOT_SELLABLE)', r[0] == 422 and err(r) == 'PARTNER_NOT_SELLABLE', r)
    r = call('POST', f'{P}/trips/{trip}/cancel', token=partner)
    check('cancel trip with paid tickets and no reason is 422', r[0] == 422 and err(r) == 'CANCEL_REASON_REQUIRED', r)


if __name__ == '__main__':
    try:
        main()
    finally:
        cleanup()
    failed = [n for n, ok in results if not ok]
    print(f'\n{len(results) - len(failed)}/{len(results)} passed')
    sys.exit(1 if failed else 0)
