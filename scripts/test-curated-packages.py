#!/usr/bin/env python3
"""Live check of CURATED-PACKAGES-CONTRACT.md (D118 "Hazir paketler") against the running stack.

Flow: a hotel partner (owner) builds a package around a real published hotel, 422 PACKAGE_INVALID cases, PUT, submit,
staff / other partner / customer are refused, the admin sees it in PENDING_REVIEW, rejects with a reason, the partner
resubmits, the admin publishes, public list and detail show it, withdraw makes the public detail 404. A WAYLO package is
created and published by the admin, then unpublished. The order link: POST /api/orders/package with the
curatedPackageId of an unpublished package is 422 PACKAGE_UNAVAILABLE. Packages are archived at the end and every
fixture row is removed. Prints PASS/FAIL and "RESULT n/m".

  python3 scripts/test-curated-packages.py

Reuses the fixtures and helpers of test-package-order.py / test-car-order.py. Credentials are never printed.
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
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


pkg = load('pkg_order', 'test-package-order.py')
car = pkg.car
call, check, data, err, psql = car.call, car.check, car.data, car.err, car.psql

created_packages = []  # package ids, removed in cleanup()
org_ids = []


def package_body(hotel_id, room_id, **over):
    body = {
        'title': 'Antalya hafta sonu ' + uuid.uuid4().hex[:4],
        'summary': 'Otel, ulasim ve arac bir arada hazir tatil paketi.',
        'description': 'Canli test paketi, sonunda silinir.',
        'nights': 2,
        'hotelId': hotel_id,
        'roomTypeId': room_id,
        'transportMode': 'BUS',
        'originCity': 'Ankara',
    }
    body.update(over)
    return body


def field_of(resp):
    body = resp[1] if isinstance(resp, tuple) else resp
    if not isinstance(body, dict):
        return None
    details = body.get('details') if isinstance(body.get('details'), dict) else {}
    # PACKAGE_INVALID carries the field in ErrorResponse.details.field (contract 4.6).
    return details.get('field') or body.get('field')


def cleanup():
    if created_packages:
        ids = ','.join("'" + p + "'" for p in created_packages)
        psql('package_booking_db', f'UPDATE orders SET curated_package_id = NULL WHERE curated_package_id IN ({ids})')
        psql('package_booking_db', f'DELETE FROM curated_packages WHERE id IN ({ids})')


def main():
    admin_email = car.env_value('WAYLO_BOOTSTRAP_ADMIN_EMAIL')
    admin_pw = car.env_value('WAYLO_BOOTSTRAP_ADMIN_PASSWORD')
    tag = uuid.uuid4().hex[:10]
    emails = {k: f'cp-{k}-{tag}@example.test' for k in ('cust', 'a', 'b', 'staff')}
    pws = {k: k[0].upper() + '1' + secrets.token_urlsafe(16) for k in emails}
    for k, e in emails.items():
        car.register(e, pws[k])
        psql('auth_db', f"UPDATE users SET email_verified = true WHERE email = '{e}'")
        time.sleep(13)  # gateway rate limit between registrations
    tok = {k: car.login(emails[k], pws[k]) for k in emails}
    admin = car.login(admin_email, admin_pw)

    print('\n=== setup: published hotel of org A, org B, staff grant ===')
    hotel, room, plan, nights, check_out = pkg.hotel_fixture(admin, tok['a'])
    org_a = pkg.hotel_state['org']
    org_b = data(call('POST', '/api/organizations', {'name': f'cp-b-{tag}', 'businessType': 'HOTEL',
                                                     'legalType': 'COMPANY'}, tok['b']))['id']
    car.created_orgs.append(org_b)
    s, r, _ = call('POST', f'/api/organizations/{org_a}/role-grants',
                   {'email': emails['staff'], 'role': 'HOTEL_STAFF', 'hotelId': hotel}, tok['a'])
    check('staff grant 201', s == 201, (s, err(r)))

    base = f'/api/partner/organizations/{org_a}/curated-packages'
    admin_base = '/api/admin/curated-packages'

    print('\n=== partner: create DRAFT ===')
    s, r, _ = call('GET', base, token=tok['a'])
    check('empty partner list 200', s == 200 and data(r) == [], (s, r))
    s, r, _ = call('POST', base, package_body(hotel, room['id']), tok['a'])
    p = data(r) or {}
    check('create 201 DRAFT', s == 201 and p.get('status') == 'DRAFT', (s, err(r), p))
    pid = p.get('id')
    if not pid:
        print('no package id, stopping')
        return finish()
    created_packages.append(pid)
    check('owner type PARTNER and organization set', p.get('ownerType') == 'PARTNER' and p.get('organizationId') == org_a, p)
    check('hotel fields copied by the server', (p.get('hotel') or {}).get('id') == hotel
          and (p.get('hotel') or {}).get('name') == 'Package test hotel' and (p.get('hotel') or {}).get('stars') == 3, p.get('hotel'))
    check('city copied from the hotel', bool(p.get('city')), p.get('city'))
    check('orderCount 0', p.get('orderCount') == 0, p.get('orderCount'))
    s, r, _ = call('GET', f'{base}/{pid}', token=tok['a'])
    check('get one 200', s == 200 and (data(r) or {}).get('id') == pid, (s, err(r)))

    print('\n=== validation: 422 PACKAGE_INVALID ===')
    bad = {
        'title too short': ({'title': 'abc'}, 'title'),
        'summary too short': ({'summary': 'kisa'}, 'summary'),
        'nights 0': ({'nights': 0}, 'nights'),
        'nights 22': ({'nights': 22}, 'nights'),
        'unknown hotel': ({'hotelId': str(uuid.uuid4())}, 'hotelId'),
        'transport without origin': ({'transportMode': 'BUS', 'originCity': None}, 'originCity'),
        'origin equals package city': ({'transportMode': 'BUS', 'originCity': p.get('city')}, 'originCity'),
        'car branch without name': ({'carBranchId': str(uuid.uuid4()), 'carBranchName': None}, 'carBranchName'),
        'bad car category': ({'carCategory': 'ROCKET'}, 'carCategory'),
        'window reversed': ({'startFrom': '2031-06-10', 'startTo': '2031-06-01'}, 'startTo'),
    }
    for label, (over, field) in bad.items():
        s, r, _ = call('POST', base, package_body(hotel, room['id'], **over), tok['a'])
        ok = s == 422 and err(r) == 'PACKAGE_INVALID'
        check(f'422 PACKAGE_INVALID: {label}', ok, (s, err(r)))
        if ok and field_of(r):
            check(f'  field is {field}', field_of(r) == field, field_of(r))
    s, r, _ = call('POST', base, package_body(hotel, room['id'], transportMode='NONE', originCity='Ankara'), tok['a'])
    q = data(r) or {}
    if q.get('id'):
        created_packages.append(q['id'])
    check('NONE transport stores no origin city', s == 201 and (q.get('transport') or {}).get('originCity') is None, (s, q.get('transport')))
    if q.get('id'):
        s, _, _ = call('DELETE', f'{base}/{q["id"]}', token=tok['a'])
        check('archive of the extra draft 204', s == 204, s)

    print('\n=== partner: PUT ===')
    s, r, _ = call('PUT', f'{base}/{pid}', package_body(hotel, room['id'], title='Guncellenmis paket basligi', nights=3), tok['a'])
    check('PUT in DRAFT 200', s == 200 and (data(r) or {}).get('title') == 'Guncellenmis paket basligi'
          and (data(r) or {}).get('nights') == 3, (s, err(r)))

    print('\n=== access: staff, other partner, customer ===')
    for who in ('staff', 'cust'):
        s, r, _ = call('GET', base, token=tok[who])
        check(f'{who} gets 403 on the partner list', s == 403, (s, err(r)))
        s, r, _ = call('POST', base, package_body(hotel, room['id']), tok[who])
        check(f'{who} gets 403 on create', s == 403, (s, err(r)))
    s, r, _ = call('GET', base, token=tok['b'])
    check('owner of B gets 403 on the path of A', s == 403, (s, err(r)))
    s, r, _ = call('GET', f'/api/partner/organizations/{org_b}/curated-packages/{pid}', token=tok['b'])
    check("A's package is 404 PACKAGE_NOT_FOUND for B", s == 404 and err(r) == 'PACKAGE_NOT_FOUND', (s, err(r)))
    s, r, _ = call('GET', base)
    check('guest 401 on the partner list', s == 401, s)
    s, r, _ = call('GET', admin_base, token=tok['a'])
    check('partner gets 403 on the admin list', s == 403, (s, err(r)))
    s, r, _ = call('GET', f'/api/curated-packages/{pid}')
    check('DRAFT is 404 PACKAGE_NOT_FOUND publicly', s == 404 and err(r) == 'PACKAGE_NOT_FOUND', (s, err(r)))

    print('\n=== submit and admin review ===')
    s, r, _ = call('POST', f'{base}/{pid}/withdraw', None, tok['a'])
    check('withdraw of a DRAFT 409 PACKAGE_STATE', s == 409 and err(r) == 'PACKAGE_STATE', (s, err(r)))
    s, r, _ = call('POST', f'{base}/{pid}/submit', None, tok['a'])
    check('submit 200 PENDING_REVIEW', s == 200 and (data(r) or {}).get('status') == 'PENDING_REVIEW', (s, err(r)))
    s, r, _ = call('PUT', f'{base}/{pid}', package_body(hotel, room['id']), tok['a'])
    check('PUT while PENDING_REVIEW 409 PACKAGE_NOT_EDITABLE', s == 409 and err(r) == 'PACKAGE_NOT_EDITABLE', (s, err(r)))
    s, r, _ = call('GET', f'{admin_base}?status=PENDING_REVIEW&size=50', token=admin)
    ids = [x.get('id') for x in (data(r) or {}).get('items', [])]
    check('admin list PENDING_REVIEW contains it', s == 200 and pid in ids, (s, err(r)))
    s, r, _ = call('GET', f'{admin_base}?status=PENDING_REVIEW', token=tok['cust'])
    check('customer gets 403 on the admin list', s == 403, (s, err(r)))
    s, r, _ = call('POST', f'{admin_base}/{pid}/reject', {'reason': 'abc'}, admin)
    check('reject with a short reason 422', s == 422, (s, err(r)))
    s, r, _ = call('POST', f'{admin_base}/{pid}/reject', {'reason': 'Aciklama eksik, ulasim bilgisini netlestirin.'}, admin)
    check('reject 200 REJECTED with reason', s == 200 and (data(r) or {}).get('status') == 'REJECTED'
          and 'netlestirin' in ((data(r) or {}).get('rejectionReason') or ''), (s, err(r)))
    s, r, _ = call('GET', f'/api/curated-packages/{pid}')
    check('REJECTED is 404 publicly', s == 404, s)
    s, r, _ = call('PUT', f'{base}/{pid}', package_body(hotel, room['id'], title='Duzeltilmis paket basligi'), tok['a'])
    check('PUT in REJECTED 200', s == 200, (s, err(r)))
    s, r, _ = call('POST', f'{base}/{pid}/submit', None, tok['a'])
    check('resubmit 200 PENDING_REVIEW', s == 200 and (data(r) or {}).get('status') == 'PENDING_REVIEW', (s, err(r)))
    s, r, _ = call('POST', f'{admin_base}/{pid}/publish', None, admin)
    check('publish 200 PUBLISHED with publishedAt', s == 200 and (data(r) or {}).get('status') == 'PUBLISHED'
          and bool((data(r) or {}).get('publishedAt')), (s, err(r)))

    print('\n=== public list and detail ===')
    s, r, _ = call('GET', f'/api/curated-packages?size=50')
    items = (data(r) or {}).get('items', [])
    check('public list needs no token and has it', s == 200 and pid in [x.get('id') for x in items], (s, err(r)))
    mine = next((x for x in items if x.get('id') == pid), {})
    check('public item has no managed fields', 'status' not in mine and 'organizationId' not in mine, list(mine))
    city = (mine.get('city') or '')
    s, r, _ = call('GET', '/api/curated-packages?city=' + urllib_quote(city.upper()))
    check('city filter ignores case', s == 200 and pid in [x.get('id') for x in (data(r) or {}).get('items', [])], (s, err(r)))
    s, r, _ = call('GET', '/api/curated-packages?city=Yokboyleschehir')
    check('other city filters it out', s == 200 and pid not in [x.get('id') for x in (data(r) or {}).get('items', [])], (s, err(r)))
    s, r, _ = call('GET', f'/api/curated-packages/{pid}')
    check('public detail 200', s == 200 and (data(r) or {}).get('title') == 'Duzeltilmis paket basligi', (s, err(r)))
    s, r, _ = call('GET', '/api/curated-packages?size=51')
    check('size 51 is refused or clamped', s in (200, 400, 422), s)

    print('\n=== withdraw ===')
    s, r, _ = call('POST', f'{base}/{pid}/withdraw', None, tok['a'])
    check('withdraw 200 DRAFT', s == 200 and (data(r) or {}).get('status') == 'DRAFT', (s, err(r)))
    s, r, _ = call('GET', f'/api/curated-packages/{pid}')
    check('withdrawn package is 404 publicly', s == 404, s)

    print('\n=== order link: unpublished package ===')
    qte = data(call('POST', '/api/quotes', {'hotelId': hotel, 'roomTypeId': room['id'], 'ratePlanId': plan['id'],
                                            'checkIn': nights[0], 'checkOut': check_out, 'rooms': 1, 'adults': 2,
                                            'childrenAges': []}, tok['cust'])[1]) or {}
    s, r, _ = call('POST', '/api/orders/package',
                   {'items': [{'vertical': 'HOTEL', 'quoteId': qte.get('quoteId')}], 'curatedPackageId': pid}, tok['cust'])
    check('unpublished curatedPackageId 422 PACKAGE_UNAVAILABLE', s == 422 and err(r) == 'PACKAGE_UNAVAILABLE', (s, err(r)))
    if s in (200, 201) and data(r):
        car.order_ids.append(data(r)['id'])
    unknown = str(uuid.uuid4())
    s, r, _ = call('POST', '/api/orders/package',
                   {'items': [{'vertical': 'HOTEL', 'quoteId': qte.get('quoteId')}], 'curatedPackageId': unknown}, tok['cust'])
    check('unknown curatedPackageId 422 PACKAGE_UNAVAILABLE', s == 422 and err(r) == 'PACKAGE_UNAVAILABLE', (s, err(r)))
    if s in (200, 201) and data(r):
        car.order_ids.append(data(r)['id'])

    print('\n=== order link: published package is stored ===')
    s, r, _ = call('POST', f'{base}/{pid}/submit', None, tok['a'])
    s2, r2, _ = call('POST', f'{admin_base}/{pid}/publish', None, admin)
    check('package published again', s == 200 and s2 == 200, (s, s2, err(r2)))
    qte2 = data(call('POST', '/api/quotes', {'hotelId': hotel, 'roomTypeId': room['id'], 'ratePlanId': plan['id'],
                                             'checkIn': nights[0], 'checkOut': check_out, 'rooms': 1, 'adults': 2,
                                             'childrenAges': []}, tok['cust'])[1]) or {}
    s, r, _ = call('POST', '/api/orders/package',
                   {'items': [{'vertical': 'HOTEL', 'quoteId': qte2.get('quoteId')}], 'curatedPackageId': pid}, tok['cust'])
    order = data(r) or {}
    if order.get('id'):
        car.order_ids.append(order['id'])
    check('order with a published package 201 and curatedPackageId returned',
          s == 201 and order.get('curatedPackageId') == pid, (s, err(r), order.get('curatedPackageId')))
    stored = psql('package_booking_db', f"SELECT curated_package_id FROM orders WHERE id='{order.get('id')}'") if order.get('id') else ''
    check('orders.curated_package_id stored', stored == pid, stored)
    s, r, _ = call('POST', '/api/orders/package', {'items': [{'vertical': 'HOTEL', 'quoteId': qte2.get('quoteId')}]}, tok['cust'])
    check('order without a package keeps curatedPackageId null (or the call is refused for the used quote)',
          s in (409, 410, 422) or (s == 201 and (data(r) or {}).get('curatedPackageId') is None), (s, err(r)))
    if s == 201 and data(r):
        car.order_ids.append(data(r)['id'])
    s, r, _ = call('POST', f'{admin_base}/{pid}/reject', {'reason': 'Test sonu, yayindan kaldiriliyor.'}, admin)
    check('admin takes it down (reject) 200 REJECTED', s == 200 and (data(r) or {}).get('status') == 'REJECTED', (s, err(r)))
    s, r, _ = call('GET', f'/api/curated-packages/{pid}')
    check('taken-down package is 404 publicly', s == 404, s)

    print('\n=== admin: WAYLO package ===')
    s, r, _ = call('POST', admin_base, package_body(hotel, room['id'], title='Waylo secimi hafta sonu'), tok['a'])
    check('partner cannot create on the admin path (403)', s == 403, (s, err(r)))
    s, r, _ = call('POST', admin_base, package_body(hotel, room['id'], title='Waylo secimi hafta sonu'), admin)
    w = data(r) or {}
    check('admin create 201 WAYLO DRAFT', s == 201 and w.get('ownerType') == 'WAYLO' and w.get('status') == 'DRAFT'
          and w.get('creatorName') == 'Waylo' and w.get('organizationId') is None, (s, err(r), w))
    wid = w.get('id')
    if wid:
        created_packages.append(wid)
        s, r, _ = call('PUT', f'{admin_base}/{wid}', package_body(hotel, room['id'], title='Waylo secimi uc gece', nights=3), admin)
        check('admin PUT in DRAFT 200', s == 200 and (data(r) or {}).get('nights') == 3, (s, err(r)))
        s, r, _ = call('POST', f'{admin_base}/{wid}/publish', None, admin)
        check('admin publish 200 PUBLISHED', s == 200 and (data(r) or {}).get('status') == 'PUBLISHED', (s, err(r)))
        s, r, _ = call('GET', f'/api/curated-packages/{wid}')
        check('WAYLO package public detail 200', s == 200 and (data(r) or {}).get('creatorName') == 'Waylo', (s, err(r)))
        s, r, _ = call('PUT', f'{admin_base}/{wid}', package_body(hotel, room['id']), admin)
        check('admin PUT while PUBLISHED 409 PACKAGE_NOT_EDITABLE', s == 409 and err(r) == 'PACKAGE_NOT_EDITABLE', (s, err(r)))
        s, r, _ = call('POST', f'{admin_base}/{wid}/unpublish', None, admin)
        check('unpublish 200 DRAFT', s == 200 and (data(r) or {}).get('status') == 'DRAFT', (s, err(r)))
        s, r, _ = call('GET', f'/api/curated-packages/{wid}')
        check('unpublished WAYLO package is 404 publicly', s == 404, s)
        s, r, _ = call('POST', f'{admin_base}/{pid}/unpublish', None, admin)
        check('unpublish of a PARTNER package is refused 409', s == 409, (s, err(r)))
        s, r, _ = call('DELETE', f'{admin_base}/{wid}', token=admin)
        check('admin archive 204', s == 204, s)
        s, r, _ = call('POST', f'{admin_base}/{wid}/publish', None, admin)
        check('publish of an ARCHIVED package 409 PACKAGE_STATE', s == 409 and err(r) == 'PACKAGE_STATE', (s, err(r)))

    print('\n=== archive ===')
    s, r, _ = call('DELETE', f'{base}/{pid}', token=tok['staff'])
    check('staff cannot archive (403)', s == 403, s)
    s, r, _ = call('DELETE', f'{base}/{pid}', token=tok['a'])
    check('partner archive 204', s == 204, s)
    s, r, _ = call('GET', base, token=tok['a'])
    check('archived package leaves the partner list', s == 200 and pid not in [x.get('id') for x in (data(r) or [])], (s, err(r)))
    s, r, _ = call('POST', f'{base}/{pid}/submit', None, tok['a'])
    check('submit of an ARCHIVED package refused (404 or 409)', s in (404, 409), (s, err(r)))

    return finish()


def urllib_quote(text):
    import urllib.parse
    return urllib.parse.quote(text)


def finish():
    results = car.results
    passed = sum(1 for _, ok in results if ok)
    print(f'\nRESULT {passed}/{len(results)}')
    return 0 if passed == len(results) else 1


if __name__ == '__main__':
    code = 1
    try:
        code = main()
    finally:
        try:
            cleanup()
        finally:
            try:
                car.cleanup()
            finally:
                pkg.hotel_cleanup()
    sys.exit(code)
