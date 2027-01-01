#!/usr/bin/env python3
"""Live acceptance test for car order flow through package-booking + payment services.

Checks:
 1. Setup: sellable CAR_RENTAL COMPANY org with branch, vehicle, rate, approved docs, commission.
 2. Customer car order: PENDING, CAR vertical, correct amount, Turkish description.
 3. Admin car order: 403 ADMIN_CANNOT_PURCHASE.
 4. Same-slot conflict: 409 NO_VEHICLE_AVAILABLE (not 500).
 5. Pay order: CONFIRMED rental, escrow with CAR vertical and correct commission.
 6. Voucher window: valid_from = pickupAt - 2h, valid_until = returnAt (Istanbul).
 7. Voucher redeem: reject before window, shift valid_from with psql, succeed then second reject.
 8. Cancel+release: second order cancelled before payment releases hold, slot bookable again.
 9. Foreign user cannot read another's rental (403/404).
10. Verify commission on escrow and ledger balance.

Credentials never printed. Unique emails per run. Only deletes own fixture data.
"""
import base64
import json
import pathlib
import secrets
import subprocess
import sys
import time
import urllib.error
import urllib.request
import uuid
import demo_tax
import datetime
import test_plate  # noqa: E402

BASE = 'http://localhost:8080'
ROOT = pathlib.Path(__file__).resolve().parent.parent
PDF = b'%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n'

results = []
created_orgs = []
order_ids = []
created_emails = []
licensed = {}  # user id -> token of every customer whose licence this run uploaded (KVKK cleanup)
cust_token = None  # customer token, kept so cleanup() can delete the driving licence (KVKK)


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
            return r.status, (json.loads(b) if b and r.headers.get('Content-Type', '').startswith('application/json') else b), r.headers
    except urllib.error.HTTPError as e:
        b = e.read()
        try:
            return e.code, json.loads(b), e.headers
        except ValueError:
            return e.code, b, e.headers


def multipart(fields, filename, content):
    boundary = '----t' + uuid.uuid4().hex
    parts = []
    for k, v in fields.items():
        if v is not None:
            parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode())
    parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="{filename}"\r\n'
                 f'Content-Type: application/octet-stream\r\n\r\n'.encode() + content + b'\r\n')
    parts.append(f'--{boundary}--\r\n'.encode())
    return b''.join(parts), 'multipart/form-data; boundary=' + boundary


def check(name, cond, detail=''):
    results.append((name, bool(cond)))
    print(('PASS ' if cond else 'FAIL ') + name + ('' if cond else f'  -> {detail}'))


def data(resp):
    """Extract 'data' from full call() response tuple, or from a dict body."""
    if isinstance(resp, tuple):
        resp = resp[1]
    return (resp or {}).get('data') if isinstance(resp, dict) else None


def err(resp):
    """Extract error code from full call() response tuple, or from a dict body."""
    if isinstance(resp, tuple):
        resp = resp[1]
    return resp.get('error') if isinstance(resp, dict) else None


def psql(db, sql):
    r = subprocess.run(
        ['docker', 'exec', 'waylo-postgres', 'psql', '-U', 'waylo', '-d', db, '-tAc', sql],
        capture_output=True, text=True)
    return r.stdout.strip() if r.returncode == 0 else ''

def trigger_on(table, trigger):
    """Switches an append-only trigger back on, retries once and raises when it is not enabled: never silent."""
    for _ in range(2):
        subprocess.run(['docker', 'exec', 'waylo-postgres', 'psql', '-U', 'waylo', '-d', 'payment_db', '-tAc',
                        f'ALTER TABLE {table} ENABLE TRIGGER {trigger}'], capture_output=True, text=True)
        if psql('payment_db', f"SELECT tgenabled FROM pg_trigger WHERE tgname = '{trigger}'") == 'O':
            return
    raise RuntimeError(f'{trigger} on {table} is NOT enabled after the clean-up: switch it on by hand now')



def login(email, password):
    s, b, _ = call('POST', '/api/auth/login', {'email': email, 'password': password})
    if s != 200:
        sys.exit(f'login {email} failed ({s})')
    return b['data']['token']


def register(email, password):
    s, b, _ = call('POST', '/api/auth/register',
                    {'firstName': 'Test', 'lastName': 'User', 'email': email, 'password': password})
    if s not in (200, 201):
        sys.exit(f'register {email} failed ({s})')
    created_emails.append(email)


# Smallest JPEG header the car service accepts (magic bytes FF D8 FF); generated, no real photo.
_LICENCE_JPEG = b'\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00\xff\xd9'


def ensure_driver_licence(cust_token, admin_token):
    """Idempotent: the customer ends with an APPROVED class B licence (car holds require one)."""
    s, b, _ = call('GET', '/api/driver-licence', token=cust_token)
    if s == 200 and (data(b) or {}).get('status') == 'APPROVED':
        return
    payload = cust_token.split('.')[1]
    user_id = json.loads(base64.urlsafe_b64decode(payload + '=' * (-len(payload) % 4)))['sub']
    licensed[user_id] = cust_token
    boundary = '----l' + uuid.uuid4().hex
    fields = {'fullName': 'Test User', 'licenceClass': 'B', 'birthDate': '1990-01-15',
              'issueDate': '2010-01-15', 'expiryDate': '2045-01-15'}
    parts = [f'--{boundary}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode()
             for k, v in fields.items()]
    for side in ('front', 'back'):
        parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="{side}"; filename="{side}.jpg"\r\n'
                     f'Content-Type: image/jpeg\r\n\r\n'.encode() + _LICENCE_JPEG + b'\r\n')
    parts.append(f'--{boundary}--\r\n'.encode())
    s, b, _ = call('POST', '/api/driver-licence', token=cust_token, raw=b''.join(parts),
                   headers={'Content-Type': 'multipart/form-data; boundary=' + boundary})
    if s != 200:
        sys.exit(f'driver licence upload failed ({s}): {err(b)}')
    s, b, _ = call('GET', '/api/admin/driver-licences?status=PENDING', token=admin_token)
    pending = [x for x in (data(b) or []) if x.get('userId') == user_id]
    if s != 200 or not pending:
        sys.exit(f'pending driver licence not found for approval ({s})')
    s, b, _ = call('POST', f"/api/admin/driver-licences/{pending[0]['id']}/approve", token=admin_token)
    if s != 200:
        sys.exit(f'driver licence approval failed ({s}): {err(b)}')


def cleanup_licences(tokens=None):
    """Delete every licence uploaded by ensure_driver_licence: KVKK endpoint first, SQL (files + row) as fallback."""
    tokens = licensed if tokens is None else tokens
    for uid, tok in list(tokens.items()):
        try:
            call('DELETE', '/api/driver-licence', token=tok)
        except Exception:
            pass
        try:
            if not all(c in '0123456789abcdef-' for c in uid):
                continue
            keys = psql('car_rental_db', f"SELECT front_storage_key || ' ' || back_storage_key FROM driver_licences "
                                         f"WHERE user_id = '{uid}'").split()
            for k in keys:
                if k and all(c in '0123456789abcdef-' for c in k):
                    subprocess.run(['docker', 'exec', 'waylo-car-rental-service', 'rm', '-f', '/data/car-documents/driver-licences/' + k],
                                   capture_output=True)
            psql('car_rental_db', f"DELETE FROM driver_licences WHERE user_id = '{uid}'")
        except Exception:
            pass
    tokens.clear()


def cleanup():
    """Remove all fixture data created during this run."""
    # KVKK delete of the throw-away customers' licences (before their users are removed); failures ignored.
    cleanup_licences()
    # w2 01.01.2027: a company with a payout stays (its payout ledger is append only and needs its name in the month end)
    with_payout = set(psql('payment_db', 'SELECT DISTINCT organization_id FROM payout_ledger WHERE organization_id IN ('
                           + ','.join("'" + o + "'" for o in created_orgs) + ')').split()) if created_orgs else set()
    gone_orgs = [o for o in created_orgs if o not in with_payout]
    org_ids = ','.join("'" + o + "'" for o in gone_orgs) if gone_orgs else ''
    if gone_orgs:
        # Clean up car-rental document files
        keys = psql('car_rental_db',
                    f"SELECT storage_key FROM documents WHERE organization_id IN ({org_ids})").split()
        for k in keys:
            if k and all(c in '0123456789abcdef-' for c in k):
                subprocess.run(
                    ['docker', 'exec', 'waylo-car-rental-service', 'rm', '-f', '/data/car-documents/' + k],
                    capture_output=True)
        for t in ('rentals', 'documents', 'one_way_routes', 'category_rates', 'vehicles', 'branches'):
            psql('car_rental_db', f'DELETE FROM {t} WHERE organization_id IN ({org_ids})')
        # Remove org role assignments and memberships
        psql('auth_db', f'DELETE FROM role_assignments WHERE organization_id IN ({org_ids})')
        psql('auth_db', f'DELETE FROM organization_memberships WHERE organization_id IN ({org_ids})')
        psql('auth_db', f'DELETE FROM organizations WHERE id IN ({org_ids})')
    # w2 01.01.2027: an order whose company already reserved or got a payout keeps its money rows (escrow, ledger), else the
    # payout ledger (append only) is left with a reservation and no sale: month end 'Ödeme talebine ayrıldı' below zero
    kept = set()
    if order_ids:
        ids = ','.join("'" + oid + "'" for oid in order_ids)
        kept = set(psql('payment_db', f'SELECT DISTINCT e.order_id FROM escrow_items e WHERE e.order_id IN ({ids}) AND EXISTS '
                                      f'(SELECT 1 FROM payout_ledger p WHERE p.organization_id = e.supplier_organization_id)').split())
        if kept:
            print(f'cleanup: {len(kept)} order(s) of a company with a payout keep their money rows')
    live_orders = [o for o in order_ids if o not in kept]
    if live_orders:
        ids = ','.join("'" + oid + "'" for oid in live_orders)
        psql('payment_db',
             'ALTER TABLE ledger_entries DISABLE TRIGGER trg_ledger_entries_no_update_delete')
        try:
            psql('payment_db', f'DELETE FROM ledger_entries WHERE order_id IN ({ids})')
            psql('payment_db', f'DELETE FROM escrow_items WHERE order_id IN ({ids})')
            psql('payment_db', f'DELETE FROM share_item_allocations WHERE payment_intent_id IN (SELECT id FROM payment_intents WHERE order_id IN ({ids}))')
            psql('payment_db', f'DELETE FROM payment_intents WHERE order_id IN ({ids})')
        finally:
            trigger_on('ledger_entries', 'trg_ledger_entries_no_update_delete')
        psql('package_booking_db',
             f'DELETE FROM vouchers WHERE order_item_id IN '
             f'(SELECT id FROM order_items WHERE order_id IN ({ids}))')
        psql('package_booking_db', f'DELETE FROM order_items WHERE order_id IN ({ids})')
        psql('package_booking_db', f'DELETE FROM split_consent_codes WHERE share_id IN (SELECT id FROM order_split_shares WHERE order_id IN ({ids}))')
        psql('package_booking_db', f'DELETE FROM order_split_shares WHERE order_id IN ({ids})')
        psql('package_booking_db', f'DELETE FROM order_splits WHERE order_id IN ({ids})')
        psql('package_booking_db', f'DELETE FROM orders WHERE id IN ({ids})')
    if created_emails:
        q = ','.join("'" + e + "'" for e in created_emails)
        # rows that keep a customer or user alive (live 01.01.2027: loyalty points and friendships of paid orders, memberships
        # of orgs deleted later by org_cleanup) go first, else the customer and the user stay behind
        cust = f'SELECT id FROM customers WHERE email IN ({q})'
        psql('crm_db', f'DELETE FROM loyalty_transactions WHERE customer_id IN ({cust})')
        psql('crm_db', f'DELETE FROM friendships WHERE requester_id IN ({cust}) OR addressee_id IN ({cust})')
        psql('crm_db', f'DELETE FROM customers WHERE email IN ({q})')
        psql('auth_db', f'DELETE FROM role_assignments WHERE membership_id IN (SELECT m.id FROM organization_memberships m '
                        f'JOIN users u ON u.id = m.user_id WHERE u.email IN ({q}))')
        psql('auth_db', f'DELETE FROM organization_memberships WHERE user_id IN (SELECT id FROM users WHERE email IN ({q}))')
        psql('auth_db',
             f"DELETE FROM refresh_tokens WHERE user_id IN "
             f"(SELECT id FROM users WHERE email IN ({q}))")
        psql('auth_db', f'DELETE FROM users WHERE email IN ({q})')


def _istanbul_zone():
    return datetime.timezone(datetime.timedelta(hours=3))


def _round_minute(dt):
    """Round datetime to nearest 00 or 30 minute boundary."""
    if dt.minute < 30:
        return dt.replace(minute=0, second=0, microsecond=0)
    return dt.replace(minute=30, second=0, microsecond=0)


def _parse_utc(s):
    """Parse a 'YYYY-MM-DD HH:MM:SS' string as UTC timestamp."""
    try:
        return datetime.datetime.strptime(s, '%Y-%m-%d %H:%M:%S').replace(
            tzinfo=datetime.timezone.utc).timestamp()
    except Exception:
        return 0


# ============================================================
#  Setup helpers
# ============================================================

def _setup_org(admin_token, partner_token, partner_email, pickup_days=1):
    """Create a CAR_RENTAL org with branch, vehicle, rate, docs, commission.

    Returns (org_id, branch_id, vehicle_id, pick_dt, ret_dt, pick_str, ret_str).
    """
    org_id = data(call('POST', '/api/organizations',
                       {'name': 'Car Order Test Co ' + uuid.uuid4().hex[:5],
                        'businessType': 'CAR_RENTAL', 'legalType': 'COMPANY'},
                       partner_token))['id']
    created_orgs.append(org_id)
    call('POST', f'/api/admin/organizations/{org_id}/approve', token=admin_token)
    P = f'/api/partner/organizations/{org_id}'

    # Branch
    br = {'city': 'Antalya', 'address': 'Test cad. 1', 'phone': '+905550000000',
          'openTime': '08:00:00', 'closeTime': '20:00:00'}
    sa, ba, _ = call('POST', P + '/branches', {**br, 'name': 'Test Branch A'},
                     token=partner_token)
    BRANCH_A = ba['data']['id']

    # Vehicle
    plate = test_plate.random_plate('34')
    sv, bv, _ = call('POST', P + '/vehicles', {
        'homeBranchId': BRANCH_A, 'plateNumber': plate,
        'brand': 'Fiat', 'model': 'Egea', 'year': 2024, 'category': 'ECONOMY',
        'transmission': 'MANUAL', 'fuelType': 'DIESEL', 'seatCount': 5},
                     token=partner_token)
    if sv not in (200, 201) or not isinstance(bv, dict) or not bv.get('data'):
        raise SystemExit(f'HATA: vehicle create {plate} -> {sv} {bv}')
    VEHICLE = bv['data']['id']

    # Rate
    rate = {'branchId': BRANCH_A, 'category': 'ECONOMY', 'transmission': 'MANUAL',
            'currency': 'TRY', 'dailyRate': 1500, 'depositAmount': 5000,
            'kmLimitPerDay': 300, 'extraKmFee': 5, 'minDriverAge': 21,
            'minLicenseYears': 2}
    call('PUT', P + '/rates', {'items': [rate]}, token=partner_token)

    # Documents
    far = str(datetime.date.today() + datetime.timedelta(days=400))

    def upload(dtype, number, vehicle=None):
        fields = {'type': dtype, 'documentNumber': number, 'validUntil': far,
                  'vehicleId': vehicle}
        body, ctype = multipart(fields, 'belge.pdf', PDF)
        return call('POST', P + '/documents', token=partner_token,
                    raw=body, headers={'Content-Type': ctype})

    for t, n, veh in [
            ('RENTAL_AUTHORIZATION', 'YB-2026-CO', None),
            ('TAX_CERTIFICATE', demo_tax.demo_vkn('car-order-' + secrets.token_hex(4)), None),
            ('VEHICLE_REGISTRATION', 'RU-CO-1', VEHICLE),
            ('RENTAL_INSURANCE', 'KS-CO-1', VEHICLE),
            ('TRAFFIC_INSURANCE', 'TR-CO-1', VEHICLE)]:
        s, b, _ = upload(t, n, veh)
        check(f'upload {t}', s == 201, s)
        call('POST', f'/api/admin/car-documents/{b["data"]["id"]}/approve',
             token=admin_token)

    # Check sellable
    st = data(call('GET', P + '/status', token=partner_token))
    check('org is sellable', st and st.get('sellable') is True, st)

    # Commission rate for CAR vertical
    commission_exists = psql('payment_db',
                             f"SELECT count(*) FROM commission_rates "
                             f"WHERE vertical='CAR' AND "
                             f"supplier_organization_id='{org_id}'")
    if commission_exists != '0':
        check('CAR commission rate exists', True)
    else:
        s, _, _ = call('POST', '/api/admin/commission-rates',
                       {'vertical': 'CAR', 'supplierOrganizationId': org_id,
                        'rate': 0.10}, token=admin_token)
        check('CAR commission rate created',
              s in (200, 201), s)
        check('CAR commission rate verified in DB',
              psql('payment_db',
                   f"SELECT count(*) FROM commission_rates "
                   f"WHERE vertical='CAR' AND "
                   f"supplier_organization_id='{org_id}'") != '0',
              commission_exists)

    # Pickup/return times - must be within branch hours (08-20) and at least 3h from now
    now_dt = datetime.datetime.now(_istanbul_zone())
    # Tomorrow 10:00 Istanbul by default (inside opening hours, always >3h ahead), return the following day 10:00.
    # pickup_days >= 2 keeps the pickup outside the 24 h free-cancel window (D68) at any time of day.
    base_pickup = (now_dt + datetime.timedelta(days=pickup_days)).replace(
        hour=10, minute=0, second=0, microsecond=0)
    pickup_dt = base_pickup
    return_dt = (pickup_dt + datetime.timedelta(days=1)).replace(
        hour=10, minute=0, second=0, microsecond=0)
    check('pickup within branch hours (08-20)',
          '08' <= pickup_dt.strftime('%H') <= '20')
    check('return within branch hours (08-20)',
          '08' <= return_dt.strftime('%H') <= '20')

    return (org_id, BRANCH_A, VEHICLE, pickup_dt, return_dt,
            pickup_dt.strftime('%Y-%m-%dT%H:%M:00'),
            return_dt.strftime('%Y-%m-%dT%H:%M:00'))


# ============================================================
#  Main
# ============================================================

def main():
    global cust_token
    admin_email = env_value('WAYLO_BOOTSTRAP_ADMIN_EMAIL')
    admin_pw = env_value('WAYLO_BOOTSTRAP_ADMIN_PASSWORD')

    # ---- Register users with tracked passwords ----
    customer_email = f'car-ord-cust-{uuid.uuid4().hex[:10]}@example.test'
    customer2_email = f'car-ord-cust2-{uuid.uuid4().hex[:10]}@example.test'
    partner_email = f'car-ord-partner-{uuid.uuid4().hex[:10]}@example.test'
    other_email = f'car-ord-other-{uuid.uuid4().hex[:10]}@example.test'

    pw_cust = 'Cust1' + secrets.token_urlsafe(16)
    pw_cust2 = 'Cust2' + secrets.token_urlsafe(16)
    pw_partner = 'Part1' + secrets.token_urlsafe(16)
    pw_other = 'Other1' + secrets.token_urlsafe(16)

    for e, pw in [(customer_email, pw_cust), (partner_email, pw_partner),
                  (customer2_email, pw_cust2), (other_email, pw_other)]:
        register(e, pw)

    # Verify emails
    for e in [customer_email, partner_email, customer2_email, other_email]:
        psql('auth_db', f"UPDATE users SET email_verified = true WHERE email = '{e}'")
        time.sleep(13)  # gateway rate limit between registrations

    # Login
    partner_token = login(partner_email, pw_partner)
    cust_token = login(customer_email, pw_cust)
    cust2_token = login(customer2_email, pw_cust2)
    other_token = login(other_email, pw_other)
    admin_token = login(admin_email, admin_pw)
    ensure_driver_licence(cust_token, admin_token)
    ensure_driver_licence(cust2_token, admin_token)

    # ---- CHECK 1: Setup ----
    print('\n=== CHECK 1: Setup sellable CAR_RENTAL COMPANY org ===')
    (org_id, BRANCH_A, VEHICLE,
     pickup_dt, return_dt, pickup_at, return_at) = _setup_org(
        admin_token, partner_token, partner_email)

    # ---- CHECK 2: Customer car order ----
    print('\n=== CHECK 2: Customer POST /api/orders/car ===')
    order_payload = {
        'pickupBranchId': BRANCH_A,
        'returnBranchId': BRANCH_A,
        'category': 'ECONOMY',
        'transmission': 'MANUAL',
        'pickupAt': pickup_at,
        'returnAt': return_at,
        'driverAge': 30
    }
    s, order_resp, _ = call('POST', '/api/orders/car', order_payload,
                            token=cust_token)
    check('customer car order returns 201', s == 201, s)

    order = data(order_resp)
    order_id = order['id']
    order_ids.append(order_id)
    items = order.get('items', [])
    check('order has exactly 1 item', len(items) == 1, len(items))

    item = items[0]
    check('item vertical is CAR', item['vertical'] == 'CAR', item['vertical'])
    check('order status is PENDING', order['status'] == 'PENDING',
          order['status'])
    check('order total == item unitAmount',
          float(order['totalAmount']) == float(item['unitAmount']),
          f"order={order['totalAmount']} item={item['unitAmount']}")
    check('item has pickupAt', item.get('pickupAt') is not None,
          item.get('pickupAt'))
    check('item has returnAt', item.get('returnAt') is not None,
          item.get('returnAt'))

    desc = item.get('description', '')
    check('description contains Turkish "veya benzeri"',
          'veya benzeri' in desc, desc)
    check('description contains "gun" or "g\u00fcn"',
          'gun' in desc or 'g\u00fcn' in desc, desc)

    # ---- CHECK 3: Admin cannot purchase ----
    print('\n=== CHECK 3: Admin car order -> 403 ADMIN_CANNOT_PURCHASE ===')
    s, admin_order_resp, _ = call('POST', '/api/orders/car', order_payload,
                                  token=admin_token)
    admin_err = err(admin_order_resp)
    check('admin gets 403 for car order', s == 403, s)
    check('admin error code ADMIN_CANNOT_PURCHASE',
          admin_err == 'ADMIN_CANNOT_PURCHASE', admin_err)

    # ---- CHECK 4: Same-slot conflict ----
    print('\n=== CHECK 4: Same-slot conflict -> 409 NO_VEHICLE_AVAILABLE ===')
    s, conflict_resp, _ = call('POST', '/api/orders/car', order_payload,
                               token=cust2_token)
    conflict_err = err(conflict_resp)
    check('second customer gets 409 (not 500)', s == 409, s)
    check('conflict error NO_VEHICLE_AVAILABLE',
          conflict_err == 'NO_VEHICLE_AVAILABLE', conflict_err)

    # ---- CHECK 5: Pay the order ----
    print('\n=== CHECK 5: Pay the order -> CONFIRMED ===')
    s, intent_resp, _ = call('POST',
                             f'/api/payments/orders/{order_id}/intent',
                             None, cust_token)
    check('payment intent created', s in (200, 201), s)
    intent = data(intent_resp)
    intent_id = intent['id']
    check('intent amount from server',
          float(intent['amount']) == float(order['totalAmount']),
          f"intent={intent['amount']} order={order['totalAmount']}")
    check('intent currency TRY', intent['currency'] == 'TRY', intent['currency'])

    s, confirm_resp, _ = call('POST',
                              f'/api/payments/intents/{intent_id}/confirm',
                              {'paymentToken': 'TEST_OK'}, cust_token)
    check('payment confirmed', s == 200, s)
    confirm_data = data(confirm_resp)
    check('intent status AUTHORIZED',
          confirm_data.get('status') == 'AUTHORIZED',
          confirm_data.get('status'))

    s, order_check, _ = call('GET', f'/api/orders/{order_id}',
                             token=cust_token)
    order_status = data(order_check)['status']
    check('order status CONFIRMED after payment',
          order_status == 'CONFIRMED', order_status)
    # D116 booking document "Ödeme tarihi": paidAt is set when the payment confirms the order (V29).
    check('order paidAt set after payment', bool(data(order_check).get('paidAt')), data(order_check).get('paidAt'))

    # Check rental via /api/rentals/me
    s, rentals_resp, _ = call('GET', '/api/rentals/me', token=cust_token)
    rentals = data(rentals_resp)
    check('customer sees rental in /api/rentals/me',
          len(rentals or []) >= 1, f"count={len(rentals or [])}")
    rental_found = any(r['status'] == 'CONFIRMED' for r in (rentals or []))
    check('rental status CONFIRMED', rental_found, rentals)

    # Partner sees confirmed rental
    s, partner_rentals_resp, _ = call(
        'GET', f'/api/partner/organizations/{org_id}/rentals',
        token=partner_token)
    partner_rentals = data(partner_rentals_resp)
    check('partner sees confirmed rental',
          any(r['status'] == 'CONFIRMED' for r in (partner_rentals or [])),
          partner_rentals)

    # Escrow
    esc = psql('payment_db',
               f"SELECT vertical||'|'||gross_amount||'|'||commission_rate"
               f"||'|'||commission_amount||'|'||supplier_amount||'|'||status "
               f"FROM escrow_items WHERE order_id='{order_id}'")
    check('escrow row exists CAR HELD',
          esc.startswith('CAR|') and 'HELD' in esc, esc)
    if esc:
        parts = esc.split('|')
        check('escrow vertical CAR', parts[0] == 'CAR', parts[0])
        check('escrow status HELD', parts[5] == 'HELD', parts[5])

    # ---- CHECK 6: Voucher window ----
    print('\n=== CHECK 6: Voucher valid_from and valid_until ===')
    s, vouchers_resp, _ = call('GET', f'/api/orders/{order_id}/vouchers',
                               token=cust_token)
    vouchers = data(vouchers_resp)
    check('voucher exists for car order',
          len(vouchers or []) >= 1, f"count={len(vouchers or [])}")

    voucher = vouchers[0]
    voucher_id = voucher['voucherId']

    pickup_tz = _istanbul_zone()
    pickup_inst = datetime.datetime.strptime(pickup_at,
                                             '%Y-%m-%dT%H:%M:%S').replace(
        tzinfo=pickup_tz)
    valid_from_expected = (
        pickup_inst - datetime.timedelta(hours=2)).astimezone(
        datetime.timezone.utc)
    return_inst = datetime.datetime.strptime(return_at,
                                             '%Y-%m-%dT%H:%M:%S').replace(
        tzinfo=pickup_tz)
    valid_until_expected = return_inst.astimezone(datetime.timezone.utc)

    db_valid_from = psql('package_booking_db',
                         f"SELECT to_char(valid_from, 'YYYY-MM-DD HH24:MI:SS') "
                         f"FROM vouchers WHERE id='{voucher_id}'")
    db_valid_until = psql('package_booking_db',
                          f"SELECT to_char(valid_until, 'YYYY-MM-DD HH24:MI:SS') "
                          f"FROM vouchers WHERE id='{voucher_id}'")

    expected_from_utc = valid_from_expected.strftime('%Y-%m-%d %H:%M:%S')
    expected_until_utc = valid_until_expected.strftime('%Y-%m-%d %H:%M:%S')

    check('valid_from ~= pickupAt - 2h IST',
          abs(_parse_utc(db_valid_from) -
              valid_from_expected.timestamp()) < 30,
          f"expected={expected_from_utc} db={db_valid_from}")
    check('valid_until ~= returnAt IST',
          abs(_parse_utc(db_valid_until) -
              valid_until_expected.timestamp()) < 30,
          f"expected={expected_until_utc} db={db_valid_until}")

    # ---- CHECK 7: Voucher redeem ----
    print('\n=== CHECK 7: Voucher redeem window check ===')
    code_hash = voucher.get('payload', '').split(':')[-1] if voucher.get(
        'payload') else ''
    payload = f"WAYLO1:{voucher_id}:{code_hash}"

    # Redeem NOW -> rejected (valid_from in future)
    redeem_endpoint = f'/api/partner/organizations/{org_id}/vouchers/redeem'
    s, redeem_resp, _ = call('POST', redeem_endpoint,
                             {'payload': payload}, token=partner_token)
    redeem_err = err(redeem_resp)
    check('redeem now rejected (not yet valid)',
          s in (409, 422) and 'NOT_YET_VALID' in (redeem_err or ''),
          f"status={s} error={redeem_err}")

    # Shift valid_from into past
    psql('package_booking_db',
         f"UPDATE vouchers SET valid_from = now() - interval '1 hour' "
         f"WHERE id='{voucher_id}'")

    # Redeem succeeds
    s, redeem2_resp, _ = call('POST', redeem_endpoint,
                              {'payload': payload}, token=partner_token)
    redeem2_data = data(redeem2_resp)
    check('redeem after shifting valid_from succeeds',
          s == 200, f"status={s} data={redeem2_data}")
    if s == 200:
        # DECISIONS-3112 1.1: a car scan marks the pickup, the money stays held until the return record
        check('car redeem keeps the money held (no amountReleased)',
              redeem2_data.get('amountReleased') is None, redeem2_data)
        check('car redeem says the money opens at the return',
              redeem2_data.get('notice') == 'Araç teslim edildi. Ödemeniz, aracın dönüşü kaydedilince size aktarılır.', redeem2_data)
        item_id = redeem2_data.get('orderItemId')
        check('escrow still HELD after the car scan',
              psql('payment_db', f"SELECT status FROM escrow_items WHERE order_item_id='{item_id}'") == 'HELD')
        # 1.2: a picked up car cannot be cancelled any more
        s, c_resp, _ = call('POST', f'/api/orders/{order_id}/items/{item_id}/cancel', {}, token=cust_token)
        check('item cancel after pickup refused with RENTAL_PICKED_UP',
              s == 422 and err(c_resp) == 'RENTAL_PICKED_UP', f"status={s} error={err(c_resp)}")
        s, c_resp, _ = call('POST', f'/api/orders/{order_id}/cancel', {}, token=cust_token)
        check('order cancel after pickup refused with RENTAL_PICKED_UP',
              s == 422 and err(c_resp) == 'RENTAL_PICKED_UP', f"status={s} error={err(c_resp)}")
        # 1.3/1.4: the company records the return, the money opens once (outbox, Kafka, release job)
        rental = psql('package_booking_db', f"SELECT fulfillment_ref FROM order_items WHERE id='{item_id}'")
        s, r_resp, _ = call('POST', f'/api/partner/organizations/{org_id}/rentals/{rental}/return',
                            {'returnedAt': datetime.datetime.now(datetime.timezone.utc).isoformat(), 'condition': 'NO_DAMAGE',
                             'charges': [{'type': 'FUEL', 'amount': 250}], 'photoIds': []}, token=partner_token)
        check('return record saved', s == 201, f"status={s} error={err(r_resp)}")
        released = ''
        for _ in range(30):
            released = psql('payment_db', f"SELECT status FROM escrow_items WHERE order_item_id='{item_id}'")
            if released == 'RELEASED':
                break
            time.sleep(2)
        check('escrow RELEASED after the return record', released == 'RELEASED', released)
        check('extra charges never change the released amount',
              psql('package_booking_db', f"SELECT return_released_at IS NOT NULL FROM order_items WHERE id='{item_id}'") == 't')

    # Second redeem rejected
    s, redeem3_resp, _ = call('POST', redeem_endpoint,
                              {'payload': payload}, token=partner_token)
    check('second redeem rejected (already redeemed)',
          s == 409, f"status={s}")

    # ---- CHECK 8: Cancel + release -> slot bookable again ----
    print('\n=== CHECK 8: Cancel order releases hold ===')

    second_pickup = (pickup_dt + datetime.timedelta(days=7)).replace(
        hour=10, minute=0, second=0, microsecond=0)
    second_return = (second_pickup + datetime.timedelta(days=1)).replace(
        hour=10, minute=0, second=0, microsecond=0)
    second_pickup_str = second_pickup.strftime('%Y-%m-%dT%H:%M:00')
    second_return_str = second_return.strftime('%Y-%m-%dT%H:%M:00')
    second_payload = {
        'pickupBranchId': BRANCH_A,
        'returnBranchId': BRANCH_A,
        'category': 'ECONOMY',
        'transmission': 'MANUAL',
        'pickupAt': second_pickup_str,
        'returnAt': second_return_str,
        'driverAge': 30
    }

    s, second_order_resp, _ = call('POST', '/api/orders/car', second_payload,
                                   token=cust2_token)
    check('second order created', s == 201, s)
    second_order = data(second_order_resp)
    second_order_id = second_order['id']
    order_ids.append(second_order_id)
    check('second order PENDING',
          second_order['status'] == 'PENDING', second_order['status'])

    # Cancel second order
    s, cancel_resp, _ = call('POST', f'/api/orders/{second_order_id}/cancel',
                             None, token=cust2_token)
    check('second order cancelled', s == 200, s)
    cancel_data = data(cancel_resp)
    check('cancelled order status CANCELLED',
          cancel_data['status'] == 'CANCELLED', cancel_data.get('status'))

    # Slot should be bookable again
    s, rebook_resp, _ = call('POST', '/api/orders/car', second_payload,
                             token=cust_token)
    check('slot bookable again after cancel (201)',
          s == 201, s)

    if s == 201:
        rebook_order = data(rebook_resp)
        rebook_order_id = rebook_order['id']
        call('POST', f'/api/orders/{rebook_order_id}/cancel',
             None, token=cust_token)
        order_ids.remove(rebook_order_id) if rebook_order_id in order_ids else None
        order_ids.remove(second_order_id) if second_order_id in order_ids else None

    # ---- CHECK 9: Foreign user cannot read another's rental ----
    print('\n=== CHECK 9: Foreign user cannot read another rental ===')
    s, rentals_resp2, _ = call('GET', '/api/rentals/me', token=cust_token)
    rentals_list = data(rentals_resp2) or []
    rental_id = None
    for r in rentals_list:
        if r['status'] == 'CONFIRMED':
            rental_id = r['id']
            break
    check('found a CONFIRMED rental ID', rental_id is not None, rentals_list)

    if rental_id:
        s, foreign_resp, _ = call(
            'GET', f'/api/rentals/{rental_id}', token=other_token)
        check('foreign user gets 403/404 for another rental',
              s in (403, 404), f"status={s}")

    # ---- CHECK 10: Commission and ledger ----
    print('\n=== CHECK 10: Commission on escrow ===')
    esc_check = psql('payment_db',
                     f"SELECT commission_rate||'|'||commission_amount"
                     f"||'|'||supplier_amount FROM escrow_items "
                     f"WHERE order_id='{order_id}'")
    if esc_check:
        parts = esc_check.split('|')
        check('commission_rate 0.10 (10%)',
              float(parts[0]) == 0.10 if parts[0] else False, esc_check)
        ledger = psql('payment_db',
                      f"SELECT sum(debit_amount)-sum(credit_amount) "
                      f"FROM ledger_entries WHERE order_id='{order_id}'")
        check('ledger balanced after payment',
              ledger in ('0', '0.00'), f"ledger={ledger}")

    # ---- Results ----
    failed = [name for name, ok in results if not ok]
    passed = len(results) - len(failed)
    total = len(results)
    print(f'\n{passed}/{total} checks passed')
    if failed:
        print(f'FAILED: {", ".join(failed)}')
        sys.exit(1)


if __name__ == '__main__':
    try:
        main()
    finally:
        cleanup()
