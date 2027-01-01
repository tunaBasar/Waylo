#!/usr/bin/env python3
"""Live rights test for the endpoints added on 31.12.2026 to 01.01.2027 (docs/contracts/AUTHZ-0101.md).

Every row of the table is probed with five callers: guest (no login), another customer, the owner of another company of
the same kind, an employee of the same company (ORGANIZATION_STAFF, on the hotel HOTEL_STAFF) and the owner (or the
admin for admin paths). Refused means 401 for the guest and 401/403/404 for the others, and the error names nothing of
the victim row. Allowed means the guard passed: 200/201/204, or 400/404/409 on a random id or an empty body (the
resource check after the guard). Plus: faked X-User-* headers, /internal/** through the gateway, masked identity numbers
in the paged lists.

Accounts: throw-away users @authz0101.walkthrough.dev (e-mail marked verified in auth_db), one company per kind for the
owner and for the rival, all removed at the end (users, memberships, organizations, the test hotel). Customer rows of
other live runs (newest order, group request, support case) are only read.

  python3 scripts/test-authz-0101.py
"""
import importlib.util
import json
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
DOMAIN = 'authz0101.walkthrough.dev'
orgs = []
DENY = (401, 403, 404)
PASSED_GUARD = (200, 201, 204, 400, 404, 409, 422)


def one(db, sql):
    v = psql(db, sql)
    return v.split('\n')[0] if v else ''


def text(b):
    if isinstance(b, (bytes, bytearray)):
        return b[:4000].decode('utf-8', 'replace')
    return json.dumps(b, ensure_ascii=False) if b is not None else ''


def multipart():
    """A tiny JPEG as the "file" part, so an upload reaches the guard instead of failing on the content type."""
    bnd = 'az' + uuid.uuid4().hex
    raw = (f'--{bnd}\r\nContent-Disposition: form-data; name="file"; filename="az.jpg"\r\nContent-Type: image/jpeg\r\n\r\n'.encode()
           + co._LICENCE_JPEG + f'\r\n--{bnd}--\r\n'.encode())
    return raw, {'Content-Type': f'multipart/form-data; boundary={bnd}'}


def send(method, path, body, token, headers=None):
    if body == 'MULTIPART':
        raw, h = multipart()
        return call(method, path, None, token, headers={**h, **(headers or {})}, raw=raw)
    return call(method, path, body, token, headers=headers)


def refused(name, method, path, token, body=None, headers=None, guest=False, secrets_=()):
    s, b, _ = send(method, path, body, token, headers=headers)
    leak = [x for x in secrets_ if x and len(str(x)) >= 4 and str(x) in text(b)]
    check(f'{name}: {method} {path.split("?")[0]} -> {s}', (s == 401 if guest else s in DENY) and not leak, (s, leak, text(b)[:160]))


def allowed(name, method, path, token, body=None, ok=PASSED_GUARD):
    s, b, _ = send(method, path, body, token)
    check(f'{name}: {method} {path.split("?")[0]} -> {s}', s in ok, (s, text(b)[:160]))
    return s, b


def probe(label, method, path, t, allow, body=None, secrets_=()):
    """allow: the callers that pass the guard, from 'C' (another customer), 'R' (rival owner), 'S' (staff), 'O' (owner)."""
    refused(f'{label} guest', method, path, None, body, guest=True)
    for who in ('C', 'R', 'S', 'O'):
        if who in allow:
            allowed(f'{label} {who}', method, path, t[who], body)
        else:
            refused(f'{label} {who}', method, path, t[who], body, secrets_=secrets_)


def main():
    tag = ''.join(chr(97 + int(c, 16) % 26) for c in uuid.uuid4().hex[:8])
    u = {k: (f'{k}-{tag}@{DOMAIN}', 'Az1' + secrets.token_urlsafe(16)) for k in ('owner', 'rival', 'staff', 'hstaff', 'hmgr', 'cust')}
    for e, pw in u.values():
        co.register(e, pw)
        psql('auth_db', f"UPDATE users SET email_verified = true WHERE email = '{e}'")
        time.sleep(13)  # the register rate limit of the gateway
    tok = {k: co.login(e, pw) for k, (e, pw) in u.items()}
    admin = co.login(co.env_value('WAYLO_BOOTSTRAP_ADMIN_EMAIL'), co.env_value('WAYLO_BOOTSTRAP_ADMIN_PASSWORD'))

    def org(owner, kind, name):
        s, b, _ = call('POST', '/api/organizations', {'name': f'{name}-{tag}', 'businessType': kind, 'legalType': 'COMPANY'}, owner)
        oid = (data(b) or {}).get('id')
        check(f'fixture: {kind} company {name}', bool(oid), (s, err(b)))
        orgs.append(oid)
        call('POST', f'/api/admin/organizations/{oid}/approve', token=admin)
        return oid

    O, R = tok['owner'], tok['rival']
    car, bus, agency, hotel_org = (org(O, k, n) for k, n in (('CAR_RENTAL', 'azcar'), ('BUS', 'azbus'),
                                                               ('TRAVEL_AGENCY', 'azagency'), ('HOTEL', 'azhotel')))
    for k, n in (('CAR_RENTAL', 'azcarr'), ('BUS', 'azbusr'), ('TRAVEL_AGENCY', 'azagencyr'), ('HOTEL', 'azhotelr')):
        org(R, k, n)
    nights = hh.nights_from(60, 2)
    h = hh.make_hotel(co, admin, O, hotel_org, nights, label='AZ')
    for o in (car, bus, agency):
        s, b, _ = call('POST', f'/api/organizations/{o}/role-grants', {'email': u['staff'][0], 'role': 'ORGANIZATION_STAFF'}, O)
        check(f'fixture: Çalışan on {o[:8]}', s in (200, 201), (s, err(b)))
    s, b, _ = call('POST', f'/api/organizations/{hotel_org}/role-grants', {'email': u['hstaff'][0], 'role': 'HOTEL_STAFF', 'hotelId': h['id']}, O)
    check('fixture: Otel personeli on the hotel', s in (200, 201), (s, err(b)))
    # D148: a second hotel of the same company, and a manager of hotel A
    h2 = hh.make_hotel(co, admin, O, hotel_org, nights, label='AZB')
    s, b, _ = call('POST', f'/api/organizations/{hotel_org}/role-grants', {'email': u['hmgr'][0], 'role': 'HOTEL_MANAGER', 'hotelId': h['id']}, O)
    check('fixture: Otel müdürü of hotel A', s in (200, 201), (s, err(b)))

    t = {'C': tok['cust'], 'R': R, 'S': tok['staff'], 'O': O}
    th = dict(t, S=tok['hstaff'])
    x = uuid.uuid4()

    print('\n=== bus: boarding and lists ===')
    bp = f'/api/bus-partner/organizations/{bus}'
    probe('boarding trips', 'GET', f'{bp}/boarding/trips', t, 'SO')
    probe('boarding list', 'GET', f'{bp}/trips/{x}/boarding', t, 'SO')
    probe('tick a ticket', 'PUT', f'{bp}/tickets/{x}/boarding', t, 'SO', body={'boarded': True})
    probe('tick a booking', 'PUT', f'{bp}/bookings/{x}/boarding', t, 'SO', body={'boarded': True})
    probe('trip lines', 'GET', f'{bp}/trips/lines', t, 'SO')
    probe('paged bookings', 'GET', f'{bp}/bookings?page=0&size=20', t, 'SO')

    print('\n=== car: season prices (owner only), rental desk ===')
    cp = f'/api/partner/organizations/{car}'
    probe('all seasons', 'GET', f'{cp}/rates/seasons', t, 'O')
    probe('bulk seasons', 'POST', f'{cp}/rates/seasons/bulk', t, 'O',
          body={'allRates': True, 'validFrom': nights[0], 'validTo': nights[-1], 'action': 'PERCENT', 'value': 5, 'preview': True})
    probe('rate seasons', 'GET', f'{cp}/rates/{x}/seasons', t, 'O')
    probe('add a season', 'POST', f'{cp}/rates/{x}/seasons', t, 'O', body={'validFrom': nights[0], 'validTo': nights[-1], 'dailyRate': 100})
    probe('change a season', 'PUT', f'{cp}/rates/{x}/seasons/{x}', t, 'O', body={'validFrom': nights[0], 'validTo': nights[-1], 'dailyRate': 100})
    probe('delete a season', 'DELETE', f'{cp}/rates/{x}/seasons/{x}', t, 'O')
    probe('paged rentals', 'GET', f'{cp}/rentals/page?phase=TO_PICK_UP', t, 'SO')
    probe('pickup photo', 'POST', f'{cp}/rentals/{x}/pickup/photos', t, 'SO', body='MULTIPART')

    print('\n=== tours, hotel, special requests, arrivals ===')
    probe('departure runs anyway', 'POST', f'/api/partner/organizations/{agency}/tours/{x}/departures/{x}/go', t, 'O', body={})
    probe('hotel arrivals', 'GET', f"/api/partner/organizations/{hotel_org}/hotel-arrivals?hotelId={h['id']}&day={nights[0]}&kind=ARRIVING", th, 'SO')
    probe('special requests of the company', 'GET', f'/api/partner/organizations/{hotel_org}/special-requests', th, 'SO')
    probe('answer a special request', 'POST', f'/api/partner/organizations/{hotel_org}/special-requests/{x}/answer', th, 'SO',
          body={'decision': 'ACCEPTED'})
    probe('own sale change', 'PUT', f"/api/hotels/{h['id']}/own-sales/{x}", th, 'SO', body={'rooms': 1, 'guestName': 'Az Test'})
    probe('support photo upload (company)', 'POST', f'/api/partner/organizations/{hotel_org}/support-cases/{x}/photos', th, 'SO', body='MULTIPART')
    probe('support photo read (company)', 'GET', f'/api/partner/organizations/{hotel_org}/support-cases/{x}/photos/{x}', th, 'SO')
    for p in ('/api/tours/places', f"/api/hotels/{h['id']}/operator"):
        s, b, _ = call('GET', p, None, None)
        check(f'public on purpose: GET {p} as guest -> {s}', s in (200, 404), s)

    print('\n=== D148: one hotel of a chain ===')
    hp = f'/api/partner/organizations/{hotel_org}'
    for who, tk in (('Otel personeli of A', tok['hstaff']), ('Otel müdürü of A', tok['hmgr'])):
        allowed(f'{who} reads the arrivals of A', 'GET', f"{hp}/hotel-arrivals?hotelId={h['id']}&day={nights[0]}&kind=ARRIVING", tk, ok=(200,))
        refused(f'{who} reads the arrivals of B', 'GET', f"{hp}/hotel-arrivals?hotelId={h2['id']}&day={nights[0]}&kind=ARRIVING", tk)
        refused(f'{who} reads own sales of B', 'GET', f"/api/hotels/{h2['id']}/own-sales?from={nights[0]}&to={nights[-1]}", tk)
        s_, b_, _ = call('GET', f'{hp}/order-items?page=0&size=50', None, tk)
        check(f'{who}: order list answers and holds no item of B ({s_})', s_ == 200 and h2['id'] not in text(b_), (s_, text(b_)[:120]))
        allowed(f'{who} reads special requests (own hotel only)', 'GET', f'{hp}/special-requests', tk, ok=(200,))
    for p in (f'{hp}/earnings', f'{hp}/payouts'):
        refused('Otel müdürü of A reads company money', 'GET', p, tok['hmgr'])
        allowed('owner reads company money', 'GET', p, O, ok=(200,))
    allowed('owner reads the arrivals of B', 'GET', f"{hp}/hotel-arrivals?hotelId={h2['id']}&day={nights[0]}&kind=ARRIVING", O, ok=(200,))

    print('\n=== customer rows of another customer (read only) ===')
    C = t['C']
    order = one('package_booking_db', "SELECT o.id||'|'||i.id FROM orders o JOIN order_items i ON i.order_id=o.id ORDER BY o.created_at DESC LIMIT 1")
    if order:
        oid, iid = order.split('|')
        for m, p, body in (('GET', f'/api/orders/{oid}/items/{iid}/date-change', None),
                           ('POST', f'/api/orders/{oid}/items/{iid}/date-change', {'newOrderId': str(x)}),
                           ('GET', f'/api/orders/{oid}/special-requests', None),
                           ('PUT', f'/api/orders/{oid}/items/{iid}/special-request', {'text': 'az'}),
                           ('GET', f'/api/orders/{oid}/cost-code', None),
                           ('PUT', f'/api/orders/{oid}/cost-code', {'code': 'AZ'}),
                           ('POST', f'/api/orders/{oid}/send-to-accounting', {}),
                           ('DELETE', f'/api/orders/{oid}/legal-acceptance', None)):
            refused('another customer', m, p, C, body)
            refused('guest', m, p, None, body, guest=True)
    change = one('package_booking_db', 'SELECT id FROM date_changes ORDER BY created_at DESC LIMIT 1')
    for p in ([f'/api/orders/date-changes/{change}/complete', f'/api/orders/date-changes/{change}/keep'] if change else []):
        refused('another customer', 'POST', p, C, {})
    gr = one('crm_db', 'SELECT id FROM group_requests ORDER BY created_at DESC LIMIT 1')
    if gr:
        refused('another customer writes into a group request', 'POST', f'/api/me/group-requests/{gr}/messages', C, {'body': 'az test'})
    ph = one('crm_db', 'SELECT case_id||\'|\'||id FROM support_message_photos WHERE message_id IS NOT NULL ORDER BY created_at DESC LIMIT 1')
    if ph:
        cid, pid = ph.split('|')
        refused('another customer reads a support photo', 'GET', f'/api/me/support-cases/{cid}/photos/{pid}', C)
    for m, p in (('GET', '/api/orders/date-changes'), ('GET', '/api/orders/me/statement?from=2026-12-01&to=2026-12-31'), ('GET', '/api/me/closing')):
        allowed('own data', m, p, C, ok=(200,))
        refused('guest', m, p, None, guest=True)
    allowed('signed-in promo check', 'POST', '/api/pricing/promo-check', C, {'promoCode': 'AZNONE', 'verticals': ['HOTEL'], 'grossAmount': 100},
            ok=(200, 422))
    refused('guest promo check', 'POST', '/api/pricing/promo-check', None, {'promoCode': 'AZNONE'}, guest=True)

    print('\n=== admin paths, faked headers ===')
    admin_id = one('auth_db', f"SELECT id FROM users WHERE email='{co.env_value('WAYLO_BOOTSTRAP_ADMIN_EMAIL')}'")
    fake = {'X-User-Role': 'ADMIN', 'X-User-Id': admin_id or str(x), 'X-User-Email': 'admin@waylo.local'}
    admin_paths = [('GET', '/api/admin/month-end?month=2026-12'), ('GET', '/api/admin/month-end.csv?month=2026-12'),
                   ('GET', f'/api/admin/month-end/detail?month=2026-12&organizationId={car}'), ('GET', '/api/admin/month-end/waiting'),
                   ('POST', f'/api/admin/payment-reconciliation/{x}/notes'), ('GET', '/api/notifications?page=0&size=5'),
                   ('GET', '/api/admin/support-cases/disputes-waiting'), ('POST', f'/api/admin/support-cases/{x}/company-question'),
                   ('POST', f'/api/admin/support-cases/{x}/outcome'), ('GET', f'/api/admin/support-cases/{x}/photos/{x}'),
                   ('GET', '/api/admin/support-cases?page=0&size=5'), ('GET', '/api/admin/group-requests?page=0&size=5'),
                   ('POST', f'/api/admin/group-requests/{x}/messages'), ('GET', f'/api/admin/orders/{x}/car-returns'),
                   ('GET', '/api/admin/tours/departures/min-decisions')]
    # valid bodies: a refused caller must get 401/403 whatever the body, never reach the validation
    bodies = {'company-question': {'body': 'az test soru'}, 'outcome': {'outcome': 'COMPANY_RIGHT', 'reason': 'az test gerekçe'},
              'notes': {'note': 'az test'}, 'messages': {'body': 'az test', 'kind': 'ANSWER'}}
    for m, p in admin_paths:
        body = bodies.get(p.rsplit('/', 1)[-1], {}) if m == 'POST' else None
        refused('guest', m, p, None, body, guest=True)
        for who in ('C', 'R', 'S'):
            refused(f'{who} with faked admin headers', m, p, t[who], body, headers=fake)
        allowed('admin', m, p, admin, body)
    s, b, _ = call('GET', f'{cp}/rates/seasons', None, t['C'], headers={'X-User-Id': one('auth_db', f"SELECT id FROM users WHERE email='{u['owner'][0]}'")})
    check(f'customer with the owner id in X-User-Id reads seasons -> {s}', s in DENY, s)

    print('\n=== /internal through the gateway ===')
    for m, p, body in (('GET', f'/internal/organizations?ids={car}', None), ('POST', '/internal/customers/phones', [str(x)]),
                       ('GET', f'/internal/user-business/{x}', None), ('POST', f'/internal/user-business/{x}/close-unpaid', {}),
                       ('POST', f'/internal/bus-bookings/{x}/arrived', {'userId': str(x)})):
        refused('guest', m, p, None, body, headers={'X-Service-Token': 'forged'}, guest=False)
        refused('owner with a forged service token', m, p, O, body, headers={'X-Service-Token': 'forged', 'X-Internal-Token': 'forged'})

    print('\n=== personal data in lists ===')
    # the paged bus bookings of the victim company (empty here) answer without full identity numbers: BookingListService
    # builds them with full=false (checked in the code); the owner list of this fixture must not fail
    s, b, _ = call('GET', f'{bp}/bookings?page=0&size=5', None, O)
    check(f'owner reads the paged bus bookings ({s})', s == 200, (s, text(b)[:120]))
    s, b, _ = call('GET', f'{cp}/rentals/page?phase=TO_PICK_UP', None, tok['staff'])
    check(f'Çalışan reads the paged rentals ({s})', s == 200, (s, text(b)[:120]))

if __name__ == '__main__':
    try:
        main()
    finally:
        co.cleanup()
        org_cleanup.delete_org_rows([o for o in orgs if o])
        org_cleanup.delete_users(co.created_emails)
    failed = [n for n, ok in co.results if not ok]
    print(f"\nRESULT: {len(co.results) - len(failed)} passed, {len(failed)} failed")
    sys.exit(1 if failed else 0)
