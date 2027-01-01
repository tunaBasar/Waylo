#!/usr/bin/env python3
"""Access test for the addresses added on 31.12 (DECISIONS-3112-CONTRACT): who must NOT see personal data, documents or money.

Every probe expects 401 (guest), 403 or 404 (anybody else), an error body without personal data of the victim row and,
for file answers, X-Content-Type-Options: nosniff and no public cache. Paths are taken from the controllers changed since
d92bee34 (@RequestMapping) and the gateway routes. Tested here:

  car-rental   GET  /api/rentals/{id}/return, /api/rentals/{id}/return/photos/{photoId}            (customer return record)
               GET/POST /api/partner/organizations/{org}/rentals/{id}/return(+/photos, /pickup-values), /rental-states
               GET  /api/admin/car-rentals/return-overdue, /{id}/return, /{id}/return/photos/{photoId}
               GET  /api/admin/driver-licences, /api/admin/driver-licences/{id}/files/{front|back|extra}
               POST /internal/rentals/{id}/pickup
  crm          GET  /api/me/group-requests/{id}, /passengers; POST /accept, /decline; DELETE /passengers
               GET  /api/admin/group-requests(/waiting, /{id}, /{id}/passengers, /{id}/passengers.csv)
               GET  /api/me/support-cases/{id} (the "İtiraz et" case of a car return)
  booking      GET/PUT /api/orders/{id}/invoice, GET /api/orders/invoice-profile, GET /internal/orders/{id}/invoice
               GET  /api/partner/organizations/{org}/order-items/{item}/invoice
               GET/POST /api/orders/{id}/legal-acceptance, GET /internal/orders/{id}/legal-acceptance, GET /api/orders/{id}
               GET  /api/orders/{id}/car-returns, /api/partner/organizations/{org}/car-money
               GET  /api/tours/{id} (draft), /api/tours/{id}/photos/{photoId} (not approved)
               GET/PUT /api/partner/organizations/{org}/tours/{id}, /departures/{dep}/travellers, /photos/{photoId}
               GET  /api/partner/organizations/{org}/agency-documents(/{id}/file)
               GET  /api/admin/tours(/{id}), /api/admin/tours/photos/{photoId}, /api/admin/agency-documents(/{id}/file)
  bus          GET  /api/bus-partner/organizations/{org}/trips/{trip}/seat-plan, /manifest; POST/DELETE seat-blocks
  hotel        GET/POST /api/hotels/{hotel}/own-sales(/{sale}/cancel)
               GET/POST /api/partner/organizations/{org}/hotel-bulk-prices(/preview, /{op}/undo)
               GET  /api/partner/organizations/{org}/hotel-reports(/csv)
               GET/POST /api/partner/organizations/{org}/channel-keys(/{key}/revoke)
               /api/channel/v1/hotels(/{hotel}/availability|rates), /reservations with a foreign key, without the scope, no key
               PUT  /api/hotels/{hotel}/amenities
  auth         GET  /internal/users/{id}/language
  payment      GET  /api/public/commission-rates (no company rate), /api/admin/commission-rates as a customer

Who: guest without login, another customer, a friend who only pays a share, owner of another company of the same kind,
an employee of the right company without the permission (HOTEL_STAFF), the channel key of another company or without the
scope. Victim rows: the hotel fixture of this run (own sale, bulk operation, channel key, split order) and the newest rows
of the other live runs (car return with photos, licence with a third file, group request with passengers, tours,
agency documents, seat blocks, invoices), read only. Own throw-away users and the hotel org are removed at the end.

  python3 scripts/test-access-3112.py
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
import split_helper  # noqa: E402

_spec = importlib.util.spec_from_file_location('car_base', HERE / 'test-car-order.py')
co = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(co)
call, check, psql, data, err = co.call, co.check, co.psql, co.data, co.err
hotel_orgs = []
DENY = (401, 403, 404)


def one(db, sql):
    v = psql(db, sql)
    return v.split('\n')[0] if v else ''


def body_text(b):
    if isinstance(b, (bytes, bytearray)):
        return b[:4000].decode('utf-8', 'replace')
    return json.dumps(b, ensure_ascii=False) if b is not None else ''


def denied(name, method, path, token=None, secrets_=(), headers=None, body=None, guest=False):
    """Probe one path: refused, and the error text names none of the victim's personal values."""
    s, b, h = call(method, path, body, token, headers=headers)
    text = body_text(b)
    leak = [x for x in secrets_ if x and len(str(x)) >= 4 and str(x) in text]
    ok = (s == 401 if guest else s in DENY) and not leak
    check(f'{name}: {method} {path.split("?")[0]} -> {s}', ok, (s, leak, text[:200]))
    return s


def file_headers(name, path, token):
    s, b, h = call('GET', path, None, token)
    if s != 200:
        check(f'{name}: legitimate file read works ({path})', False, s)
        return
    cc = (h.get('Cache-Control') or '').lower()
    ok = (h.get('X-Content-Type-Options') or '').lower() == 'nosniff' and 'public' not in cc and ('no-store' in cc or 'private' in cc)
    check(f'{name}: nosniff and no public cache', ok, (h.get('X-Content-Type-Options'), cc))


def sub(token):
    import base64
    p = token.split('.')[1]
    return json.loads(base64.urlsafe_b64decode(p + '=' * (-len(p) % 4)))['sub']


def main():
    tag = ''.join(chr(97 + int(c, 16) % 26) for c in uuid.uuid4().hex[:8])  # letters only: names are validated
    u = {k: (f'acc-{k}-{tag}@example.test', 'Ac1' + secrets.token_urlsafe(16))
         for k in ('owner', 'cust', 'friend', 'stranger', 'rival', 'staff')}
    for e, pw in u.values():
        co.register(e, pw)
        psql('auth_db', f"UPDATE users SET email_verified = true WHERE email = '{e}'")
        time.sleep(13)
    t = {k: co.login(e, pw) for k, (e, pw) in u.items()}
    t['admin'] = co.login(co.env_value('WAYLO_BOOTSTRAP_ADMIN_EMAIL'), co.env_value('WAYLO_BOOTSTRAP_ADMIN_PASSWORD'))
    S, F, R, W = t['stranger'], t['friend'], t['rival'], t['staff']

    # ---- own hotel fixture: victim org (owner), rival hotel org, staff without manage permission ----
    org = hh.make_org(co, t['admin'], t['owner'], 'acc')
    rival_org = hh.make_org(co, t['admin'], R, 'accr')
    hotel_orgs.extend([org, rival_org])
    nights = hh.nights_from(55, 3)
    h = hh.make_hotel(co, t['admin'], t['owner'], org, nights, label='AC')
    call('POST', '/api/admin/commission-rates', {'vertical': 'HOTEL', 'supplierOrganizationId': org, 'rate': 0.1234}, t['admin'])
    call('POST', f'/api/organizations/{org}/role-grants', {'email': u['staff'][0], 'role': 'HOTEL_STAFF', 'hotelId': h['id']}, t['owner'])
    guest_name = f'Gizli Misafir {tag}'
    s, b, _ = call('POST', f"/api/hotels/{h['id']}/own-sales", {'roomTypeId': h['room']['id'], 'checkIn': nights[0],
                   'checkOut': nights[1], 'rooms': 1, 'guestName': guest_name, 'note': 'acc test'}, t['owner'])
    sale = (data(b) or {}).get('id')
    check('fixture: own sale created', bool(sale), (s, err(b)))
    bulk = {'hotelIds': [h['id']], 'from': nights[0], 'to': nights[-1], 'weekdays': [1, 2, 3, 4, 5, 6, 7],
            'action': 'PERCENT_UP', 'value': 1, 'rounding': 0}
    s, b, _ = call('POST', f'/api/partner/organizations/{org}/hotel-bulk-prices', bulk, t['owner'])
    op = ((data(b) or {}).get('operation') or data(b) or {}).get('id')
    check('fixture: bulk price operation applied', bool(op), (s, err(b)))
    s, b, _ = call('POST', f'/api/partner/organizations/{org}/channel-keys', {'name': 'acc-read', 'permissions': ['AVAILABILITY_READ']}, t['owner'])
    key_ro = (data(b) or {}).get('secret')
    key_id = ((data(b) or {}).get('key') or {}).get('id')
    s, b, _ = call('POST', f'/api/partner/organizations/{rival_org}/channel-keys', {'name': 'acc-rival', 'permissions': ['AVAILABILITY_READ', 'RATES_WRITE']}, R)
    key_rival = (data(b) or {}).get('secret')
    check('fixture: channel keys for victim and rival', bool(key_ro and key_rival))

    # split order with roomGuests: owner = cust, friend pays a share
    q = hh.quote(co, t['cust'], h, nights[1], nights[2])
    s, b, _ = call('POST', '/api/orders/package', {'items': [{'vertical': 'HOTEL', 'quoteId': q.get('quoteId'),
                   'guestFirstName': 'Ana', 'guestLastName': f'Sahip{tag}'}]}, t['cust'])
    oid = (data(b) or {}).get('id')
    if oid:
        co.order_ids.append(oid)
    check('fixture: hotel order', bool(oid), (s, err(b)))
    call('PUT', f'/api/orders/{oid}/invoice', {'kind': 'CORPORATE', 'title': f'Gizli Ltd {tag}', 'taxOffice': 'Kadıköy',
         'taxNumber': '1234567890', 'address': f'Gizli Sokak {tag}', 'email': f'fatura-{tag}@example.test'}, t['cust'])
    split_helper.make_friends(t['cust'], F, u['friend'][0])
    s, sp, _ = split_helper._call('POST', f'/api/orders/{oid}/split', {'participantIds': [sub(F)]}, t['cust'])
    share = next((x['shareId'] for x in (sp or {}).get('shares', []) if x.get('participantId') == sub(F)), None)
    split_helper._call('POST', f'/api/orders/{oid}/split/shares/{share}/accept', None, F)
    pii_order = [f'Sahip{tag}', f'Gizli Ltd {tag}', '1234567890', f'Gizli Sokak {tag}', u['cust'][0]]

    print('\n=== orders: invoice, contract, acceptance, roomGuests ===')
    for who, tok in (('stranger', S), ('rival company', R)):
        denied(f'{who} reads the order', 'GET', f'/api/orders/{oid}', tok, pii_order)
        denied(f'{who} reads the company invoice', 'GET', f'/api/orders/{oid}/invoice', tok, pii_order)
        denied(f'{who} writes the invoice', 'PUT', f'/api/orders/{oid}/invoice', tok, pii_order, body={'kind': 'PERSONAL'})
        s_, b_, _ = call('GET', f'/api/orders/{oid}/legal-acceptance', None, tok)
        check(f'{who} reads acceptances: refused or only the own (empty) rows', s_ in DENY or (s_ == 200 and data(b_) == []), (s_, body_text(b_)[:120]))
        denied(f'{who} reads car returns of the order', 'GET', f'/api/orders/{oid}/car-returns', tok, pii_order)
    denied('guest reads the order', 'GET', f'/api/orders/{oid}', None, pii_order, guest=True)
    denied('guest reads the invoice', 'GET', f'/api/orders/{oid}/invoice', None, pii_order, guest=True)
    s, b, _ = call('GET', f'/api/orders/{oid}/invoice', None, F)
    check('share payer: company invoice of the owner hidden', s in DENY or not any(x in body_text(b) for x in pii_order[1:4]), (s, body_text(b)[:160]))
    s, b, _ = call('GET', f'/api/orders/{oid}', None, F)
    txt = body_text(b)
    check('share payer: no invoice data and no owner e-mail in the order answer', s in DENY or not any(x in txt for x in pii_order[1:]),
          (s, [x for x in pii_order if x in txt]))
    s, b, _ = call('GET', '/api/orders/invoice-profile', None, S)
    check('stranger: invoice profile is only the own (empty)', not any(x in body_text(b) for x in pii_order), body_text(b)[:120])
    item = one('package_booking_db', f"SELECT id FROM order_items WHERE order_id='{oid}'")
    denied('rival company reads the invoice of the item', 'GET', f'/api/partner/organizations/{rival_org}/order-items/{item}/invoice', R, pii_order)
    denied('rival company reads through the victim org', 'GET', f'/api/partner/organizations/{org}/order-items/{item}/invoice', R, pii_order)
    for p in (f'/internal/orders/{oid}/invoice', f'/internal/orders/{oid}/legal-acceptance', f'/internal/users/{sub(t["cust"])}/language'):
        denied('normal user on /internal through the gateway', 'GET', p, S, pii_order)
    denied('customer on /internal rental pickup', 'POST', f'/internal/rentals/{uuid.uuid4()}/pickup', S, body={})

    print('\n=== hotel: own sales, bulk prices, reports, channel keys, amenities ===')
    pii_hotel = [guest_name]
    for who, tok in (('rival owner', R), ('staff without permission', W), ('stranger', S)):
        if tok is W:
            # d48cecc6: the reception (HOTEL_STAFF of this hotel, RESERVATION_READ) reads phone bookings next to the orders
            s_, b_, _ = call('GET', f"/api/hotels/{h['id']}/own-sales?from={nights[0]}&to={nights[-1]}", None, tok)
            check('hotel staff of this hotel reads its own sales (reception)', s_ == 200, s_)
        else:
            denied(f'{who} lists own sales', 'GET', f"/api/hotels/{h['id']}/own-sales?from={nights[0]}&to={nights[-1]}", tok, pii_hotel)
        denied(f'{who} cancels an own sale', 'POST', f"/api/hotels/{h['id']}/own-sales/{sale}/cancel", tok, pii_hotel, body={})
        denied(f'{who} previews bulk prices', 'POST', f'/api/partner/organizations/{org}/hotel-bulk-prices/preview', tok, body=bulk)
        s_, b_, _ = call('GET', f'/api/partner/organizations/{org}/hotel-bulk-prices', None, tok)
        check(f'{who} lists bulk operations: refused or empty', s_ in DENY or (s_ == 200 and op not in body_text(b_)), (s_, body_text(b_)[:120]))
        denied(f'{who} undoes a bulk operation', 'POST', f'/api/partner/organizations/{org}/hotel-bulk-prices/{op}/undo', tok, body={})
        denied(f'{who} reads reports', 'GET', f'/api/partner/organizations/{org}/hotel-reports?month={nights[0][:7]}', tok)
        denied(f'{who} downloads report CSV', 'GET', f'/api/partner/organizations/{org}/hotel-reports/csv?month={nights[0][:7]}', tok)
        denied(f'{who} lists channel keys', 'GET', f'/api/partner/organizations/{org}/channel-keys', tok)
        denied(f'{who} creates a channel key', 'POST', f'/api/partner/organizations/{org}/channel-keys', tok, body={'name': 'x', 'permissions': ['RATES_WRITE']})
        denied(f'{who} revokes a channel key', 'POST', f'/api/partner/organizations/{org}/channel-keys/{key_id}/revoke', tok, body={})
        denied(f'{who} writes amenities', 'PUT', f"/api/hotels/{h['id']}/amenities", tok, body={'hotel': [], 'rooms': {}})
    denied('rival bulk prices on the victim hotel through the own org', 'POST',
           f'/api/partner/organizations/{rival_org}/hotel-bulk-prices/preview', R, body=bulk)
    denied('rival report for the victim hotel through the own org', 'GET',
           f"/api/partner/organizations/{rival_org}/hotel-reports?month={nights[0][:7]}&hotelId={h['id']}", R)
    ch = '/api/channel/v1/hotels'
    denied('channel API without a key', 'GET', ch, None, guest=True)
    denied('rival key reads victim availability', 'GET', f"{ch}/{h['id']}/availability?from={nights[0]}&to={nights[1]}", None,
           headers={'X-Api-Key': key_rival})
    denied('rival key writes victim rates', 'PUT', f"{ch}/{h['id']}/rates", None, headers={'X-Api-Key': key_rival},
           body={'items': [{'roomTypeId': h['room']['id'], 'ratePlanId': h['plan']['id'], 'date': nights[0], 'occupancy': 2, 'amount': 1, 'currency': 'TRY'}]})
    denied('read-only key writes rates', 'PUT', f"{ch}/{h['id']}/rates", None, headers={'X-Api-Key': key_ro},
           body={'items': [{'roomTypeId': h['room']['id'], 'ratePlanId': h['plan']['id'], 'date': nights[0], 'occupancy': 2, 'amount': 1, 'currency': 'TRY'}]})
    denied('read-only key reads reservations', 'GET', '/api/channel/v1/reservations', None, pii_order, headers={'X-Api-Key': key_ro})
    s, b, _ = call('GET', ch, None, headers={'X-Api-Key': key_rival})
    check('rival key lists only its own hotels', h['id'] not in body_text(b), (s, body_text(b)[:160]))

    print('\n=== commission rates ===')
    s, b, _ = call('GET', '/api/public/commission-rates')
    txt = body_text(b)
    check('public commission rates: no company rate (0.1234) and no organization id', '0.1234' not in txt and org not in txt, txt[:200])
    denied('customer on admin commission rates', 'GET', '/api/admin/commission-rates', S)

    print('\n=== car return, licence ===')
    rr = one('car_rental_db', 'SELECT p.rental_id||\'|\'||p.id||\'|\'||p.organization_id FROM rental_return_photos p ORDER BY p.created_at DESC LIMIT 1')
    if rr:
        rental, photo, corg = rr.split('|')
        cust_of = one('car_rental_db', f"SELECT customer_id FROM rentals WHERE id='{rental}'")
        for who, tok in (('stranger', S), ('rival company', R)):
            denied(f'{who} reads the return record', 'GET', f'/api/rentals/{rental}/return', tok)
            denied(f'{who} reads a return photo', 'GET', f'/api/rentals/{rental}/return/photos/{photo}', tok)
            denied(f'{who} reads the return through the partner path', 'GET', f'/api/partner/organizations/{corg}/rentals/{rental}/return', tok)
            denied(f'{who} reads a partner return photo', 'GET', f'/api/partner/organizations/{corg}/rentals/{rental}/return/photos/{photo}', tok)
            denied(f'{who} writes a return', 'POST', f'/api/partner/organizations/{corg}/rentals/{rental}/return', tok, body={})
            denied(f'{who} writes pickup values', 'POST', f'/api/partner/organizations/{corg}/rentals/{rental}/pickup-values', tok, body={})
            denied(f'{who} reads rental states', 'GET', f'/api/partner/organizations/{corg}/rental-states', tok)
            denied(f'{who} reads car money', 'GET', f'/api/partner/organizations/{corg}/car-money', tok)
        denied('guest reads a return photo', 'GET', f'/api/rentals/{rental}/return/photos/{photo}', None, guest=True)
        for p in ('/api/admin/car-rentals/return-overdue', f'/api/admin/car-rentals/{rental}/return',
                  f'/api/admin/car-rentals/{rental}/return/photos/{photo}'):
            denied('customer on admin car returns', 'GET', p, S)
        file_headers('admin return photo', f'/api/admin/car-rentals/{rental}/return/photos/{photo}', t['admin'])
        case = one('crm_db', f"SELECT id FROM support_cases WHERE customer_id='{cust_of}' ORDER BY created_at DESC LIMIT 1") if cust_of else ''
        if case:
            denied('stranger reads the objection case', 'GET', f'/api/me/support-cases/{case}', S)
    else:
        print('SKIP no car return with photos on this stack')
    lic = one('car_rental_db', "SELECT id||'|'||full_name FROM driver_licences WHERE extra_storage_key IS NOT NULL ORDER BY created_at DESC LIMIT 1") \
        or one('car_rental_db', "SELECT id||'|'||full_name FROM driver_licences ORDER BY created_at DESC LIMIT 1")
    if lic:
        lid, lname = lic.split('|', 1)
        denied('customer lists licences', 'GET', '/api/admin/driver-licences', S, [lname])
        for side in ('front', 'back', 'extra'):
            denied(f'customer reads licence file {side}', 'GET', f'/api/admin/driver-licences/{lid}/files/{side}', S, [lname])
        denied('guest reads licence file', 'GET', f'/api/admin/driver-licences/{lid}/files/front', None, guest=True)
        file_headers('admin licence file', f'/api/admin/driver-licences/{lid}/files/front', t['admin'])
        s, b, _ = call('GET', '/api/driver-licence/files/extra', None, S)
        check('stranger has no third file of anybody', s in DENY, s)

    print('\n=== group requests ===')
    g = one('crm_db', "SELECT r.id FROM group_requests r WHERE EXISTS (SELECT 1 FROM group_passengers p WHERE p.request_id=r.id) ORDER BY r.created_at DESC LIMIT 1") \
        or one('crm_db', 'SELECT id FROM group_requests ORDER BY created_at DESC LIMIT 1')
    if g:
        contact = one('crm_db', f"SELECT coalesce(contact_email,'') FROM group_requests WHERE id='{g}'")
        for p, m in ((f'/api/me/group-requests/{g}', 'GET'), (f'/api/me/group-requests/{g}/passengers', 'GET'),
                     (f'/api/me/group-requests/{g}/accept', 'POST'), (f'/api/me/group-requests/{g}/decline', 'POST'),
                     (f'/api/me/group-requests/{g}/passengers', 'DELETE')):
            # a valid-looking offerId so the request reaches the ownership check, not the 422 for a missing offerId
            denied('stranger on a group request', m, p, S, [contact], body={'offerId': str(uuid.uuid4())} if m == 'POST' else None)
        for p in ('/api/admin/group-requests', '/api/admin/group-requests/waiting', f'/api/admin/group-requests/{g}',
                  f'/api/admin/group-requests/{g}/passengers', f'/api/admin/group-requests/{g}/passengers.csv'):
            denied('customer on admin group requests', 'GET', p, S, [contact])
        denied('guest on a group request', 'GET', f'/api/me/group-requests/{g}', None, guest=True)
        s, b, h_ = call('GET', f'/api/admin/group-requests/{g}/passengers.csv', None, t['admin'])
        if s == 200:
            cc = (h_.get('Cache-Control') or '').lower()
            check('passenger CSV export: nosniff and no public cache', (h_.get('X-Content-Type-Options') or '').lower() == 'nosniff'
                  and 'public' not in cc and ('no-store' in cc or 'private' in cc), (h_.get('X-Content-Type-Options'), cc))

    print('\n=== tours and agencies ===')
    draft = one('package_booking_db', "SELECT id||'|'||organization_id FROM tours WHERE status NOT IN ('PUBLISHED') ORDER BY created_at DESC LIMIT 1")
    if draft:
        tid, aorg = draft.split('|')
        denied('guest reads a draft tour', 'GET', f'/api/tours/{tid}', None)
        for who, tok in (('stranger', S), ('rival company', R)):
            denied(f'{who} reads the partner tour', 'GET', f'/api/partner/organizations/{aorg}/tours/{tid}', tok)
            denied(f'{who} edits the partner tour', 'PUT', f'/api/partner/organizations/{aorg}/tours/{tid}', tok, body={})
            denied(f'{who} lists agency documents', 'GET', f'/api/partner/organizations/{aorg}/agency-documents', tok)
        for p in ('/api/admin/tours', f'/api/admin/tours/{tid}', '/api/admin/agency-documents'):
            denied('customer on admin tours', 'GET', p, S)
    ph = one('package_booking_db', "SELECT p.id||'|'||t.id||'|'||t.organization_id FROM tour_photos p JOIN tours t ON t.id=p.tour_id "
                                   "WHERE p.review_status<>'APPROVED' ORDER BY p.created_at DESC LIMIT 1")
    if ph:
        pid, tid2, aorg2 = ph.split('|')
        denied('guest reads a photo before approval', 'GET', f'/api/tours/{tid2}/photos/{pid}', None)
        denied('stranger reads the partner photo', 'GET', f'/api/partner/organizations/{aorg2}/tours/{tid2}/photos/{pid}', S)
        denied('customer reads the admin photo', 'GET', f'/api/admin/tours/photos/{pid}', S)
        file_headers('admin tour photo', f'/api/admin/tours/photos/{pid}', t['admin'])
    doc = one('package_booking_db', "SELECT id||'|'||organization_id FROM agency_documents ORDER BY created_at DESC LIMIT 1")
    if doc:
        did, dorg = doc.split('|')
        denied('stranger reads an agency document', 'GET', f'/api/partner/organizations/{dorg}/agency-documents/{did}/file', S)
        denied('customer reads the admin agency document', 'GET', f'/api/admin/agency-documents/{did}/file', S)
        denied('guest reads the admin agency document', 'GET', f'/api/admin/agency-documents/{did}/file', None, guest=True)
        file_headers('admin agency document', f'/api/admin/agency-documents/{did}/file', t['admin'])
    dep = one('package_booking_db', "SELECT d.id||'|'||t.id||'|'||t.organization_id FROM tour_departures d JOIN tours t ON t.id=d.tour_id "
                                    "WHERE d.taken > 0 ORDER BY d.created_at DESC LIMIT 1")
    if dep:
        depid, tid3, aorg3 = dep.split('|')
        for who, tok in (('stranger', S), ('rival company', R)):
            denied(f'{who} reads the traveller list', 'GET', f'/api/partner/organizations/{aorg3}/tours/{tid3}/departures/{depid}/travellers', tok)

    print('\n=== bus: seat plan, blocks, manifest ===')
    blk = one('bus_db', "SELECT trip_id||'|'||id||'|'||organization_id||'|'||coalesce(passenger_name,'') FROM seat_blocks "
                        "WHERE released_at IS NULL ORDER BY created_at DESC LIMIT 1")
    if blk:
        trip, bid, borg, pname = blk.split('|')
        for who, tok in (('stranger', S), ('rival company', R)):
            denied(f'{who} reads the seat plan', 'GET', f'/api/bus-partner/organizations/{borg}/trips/{trip}/seat-plan', tok, [pname])
            denied(f'{who} reads the manifest', 'GET', f'/api/bus-partner/organizations/{borg}/trips/{trip}/manifest', tok, [pname])
            denied(f'{who} blocks a seat', 'POST', f'/api/bus-partner/organizations/{borg}/trips/{trip}/seat-blocks', tok, body={'fromSeq': 0, 'toSeq': 1, 'seats': [{'seatNo': 1}]})
            denied(f'{who} releases a block', 'DELETE', f'/api/bus-partner/organizations/{borg}/trips/{trip}/seat-blocks/{bid}', tok)


if __name__ == '__main__':
    try:
        main()
    finally:
        if co.order_ids:
            ids = ','.join("'" + o + "'" for o in co.order_ids)
            psql('package_booking_db', f'DELETE FROM order_legal_acceptances WHERE order_id IN ({ids})')
            psql('package_booking_db', f'DELETE FROM order_invoices WHERE order_id IN ({ids})')
        if co.created_emails:
            q = ','.join("'" + e + "'" for e in co.created_emails)
            uids = psql('auth_db', f'SELECT id FROM users WHERE email IN ({q})').split()
            if uids:
                psql('package_booking_db', 'DELETE FROM customer_invoice_profiles WHERE customer_id IN ('
                     + ','.join("'" + x + "'" for x in uids) + ')')
            psql('crm_db', f'DELETE FROM friendships WHERE requester_id IN (SELECT id FROM customers WHERE email IN ({q})) '
                           f'OR addressee_id IN (SELECT id FROM customers WHERE email IN ({q}))')
        if hotel_orgs:
            o = ','.join("'" + x + "'" for x in hotel_orgs)
            psql('hotel_db', f'DELETE FROM channel_api_keys WHERE organization_id IN ({o})')
            psql('hotel_db', f'DELETE FROM bulk_price_changes WHERE operation_id IN (SELECT id FROM bulk_price_operations WHERE organization_id IN ({o}))')
            psql('hotel_db', f'DELETE FROM bulk_price_operations WHERE organization_id IN ({o})')
            psql('hotel_db', f'DELETE FROM hotel_own_sales WHERE hotel_id IN (SELECT id FROM hotels WHERE organization_id IN ({o}))')
            psql('payment_db', f'DELETE FROM commission_rates WHERE supplier_organization_id IN ({o})')
        co.cleanup()
        if hotel_orgs:
            org_cleanup.delete_org_rows(hotel_orgs)
    failed = [n for n, ok in co.results if not ok]
    print(f"\nRESULT: {len(co.results) - len(failed)} passed, {len(failed)} failed")
    sys.exit(1 if failed else 0)
