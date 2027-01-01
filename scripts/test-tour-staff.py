#!/usr/bin/env python3
"""Live test s4 (01.01.2027): the "Çalışan" (ORGANIZATION_STAFF, TOUR_DESK) of a travel agency changes no tour.

Owner and staff are throw-away users @tourstaff.walkthrough.dev. The owner makes a draft tour with one departure, the
staff then tries create, read for editing, edit, send for review, withdraw, archive, add and change a departure (price),
open or close a departure and cancel it: each answer must be 403 and the tour unchanged. The staff list of tours must
carry no price (tour, child, single supplement, departure prices). Everything is removed at the end.

  python3 scripts/test-tour-staff.py
"""
import datetime
import importlib.util
import pathlib
import secrets
import sys
import time
import uuid

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import org_cleanup  # noqa: E402

_spec = importlib.util.spec_from_file_location('car_base', HERE / 'test-car-order.py')
co = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(co)
call, check, psql, data, err = co.call, co.check, co.psql, co.data, co.err
_tspec = importlib.util.spec_from_file_location('tours_base', HERE / 'test-tours.py')
tt = importlib.util.module_from_spec(_tspec)
_tspec.loader.exec_module(tt)
DOMAIN = 'tourstaff.walkthrough.dev'
PRICE_KEYS = ('priceAdult', 'priceChild', 'singleSupplement')


def main():
    tag = uuid.uuid4().hex[:8]
    u = {k: (f'{k}-{tag}@{DOMAIN}', 'Az1' + secrets.token_urlsafe(16)) for k in ('owner', 'staff')}
    for e, pw in u.values():
        co.register(e, pw)
        psql('auth_db', f"UPDATE users SET email_verified = true WHERE email = '{e}'")
        time.sleep(13)  # register rate limit of the gateway
    O, S = (co.login(*u[k]) for k in ('owner', 'staff'))
    admin = co.login(co.env_value('WAYLO_BOOTSTRAP_ADMIN_EMAIL'), co.env_value('WAYLO_BOOTSTRAP_ADMIN_PASSWORD'))
    orgs, tours = [], []
    try:
        s, b, _ = call('POST', '/api/organizations', {'name': f'tsagency-{tag}', 'businessType': 'TRAVEL_AGENCY', 'legalType': 'COMPANY'}, O)
        org = (data(b) or {}).get('id')
        check('fixture: agency', bool(org), (s, err(b)))
        orgs.append(org)
        call('POST', f'/api/admin/organizations/{org}/approve', token=admin)
        s, b, _ = call('POST', f'/api/organizations/{org}/role-grants', {'email': u['staff'][0], 'role': 'ORGANIZATION_STAFF'}, O)
        check('fixture: Çalışan of the agency', s in (200, 201), (s, err(b)))
        P = f'/api/partner/organizations/{org}/tours'
        s, b, _ = call('POST', P, tt.tour_body(), O)
        tour = (data(b) or {}).get('id')
        check('fixture: owner saves a draft tour', s == 201 and bool(tour), (s, err(b)))
        tours.append(tour)
        day = str(datetime.date.today() + datetime.timedelta(days=40))
        s, b, _ = call('POST', f'{P}/{tour}/departures', {'date': day, 'time': '05:30', 'capacity': 10, 'priceAdult': 7200, 'priceChild': 3100}, O)
        dep = (data(b) or {}).get('id')
        check('fixture: owner adds a departure at 7.200 TL', s in (200, 201) and bool(dep), (s, err(b)))

        print('\n=== staff changes nothing (403) ===')
        probes = [
            ('create a tour', 'POST', P, tt.tour_body(title='Staff turu')),
            ('open a tour for editing', 'GET', f'{P}/{tour}', None),
            ('edit a tour (price)', 'PUT', f'{P}/{tour}', tt.tour_body(priceAdult=1)),
            ('send for review', 'POST', f'{P}/{tour}/submit', None),
            ('withdraw (Yayından kaldır)', 'POST', f'{P}/{tour}/withdraw', None),
            ('archive (Arşivle)', 'DELETE', f'{P}/{tour}', None),
            ('add a departure', 'POST', f'{P}/{tour}/departures', {'date': day, 'time': '09:00', 'capacity': 5}),
            ('change the departure price', 'PUT', f'{P}/{tour}/departures/{dep}', {'priceAdult': 1, 'priceChild': 1}),
            ('close the departure', 'POST', f'{P}/{tour}/departures/{dep}/state', {'state': 'CLOSED'}),
            ('cancel the departure', 'POST', f'{P}/{tour}/departures/{dep}/cancel', {'reason': 'staff'}),
            ('run below the minimum', 'POST', f'{P}/{tour}/departures/{dep}/go', None),
        ]
        for name, method, path, body in probes:
            s, b, _ = call(method, path, body, S)
            check(f'staff: {name} -> {s}', s == 403, (s, err(b)))
        s, b, _ = call('GET', f'{P}/{tour}', token=O)
        t = data(b) or {}
        d = next((x for x in t.get('departures') or [] if x.get('id') == dep), {})
        check('owner: tour and departure unchanged after the staff tries', s == 200 and t.get('status') == 'DRAFT'
              and float(t.get('priceAdult') or 0) == 5000 and float(d.get('priceAdult') or 0) == 7200
              and d.get('state') == 'OPEN' and len(t.get('departures') or []) == 1, (s, t.get('status'), t.get('priceAdult'), d))

        print('\n=== staff list without prices, owner list with ===')
        s, b, _ = call('GET', P, token=S)
        mine = next((x for x in data(b) or [] if x.get('id') == tour), {})
        leaks = [k for k in PRICE_KEYS if mine.get(k) is not None] + [
            f'departure.{k}' for x in mine.get('departures') or [] for k in ('priceAdult', 'priceChild') if x.get(k) is not None]
        check('staff: the tour list answers 200 with the departure', s == 200 and len(mine.get('departures') or []) == 1, (s, err(b)))
        check('staff: no price in the tour list', s == 200 and not leaks, leaks)
        s, b, _ = call('GET', P, token=O)
        mine = next((x for x in data(b) or [] if x.get('id') == tour), {})
        check('owner: the tour list keeps the prices', s == 200 and float(mine.get('priceAdult') or 0) == 5000
              and float(((mine.get('departures') or [{}])[0]).get('priceAdult') or 0) == 7200, mine.get('priceAdult'))
    finally:
        t = ','.join(f"'{x}'" for x in tours if x)
        if t:
            for table in ('tour_holds', 'tour_photos', 'tour_departures'):
                psql('package_booking_db', f'DELETE FROM {table} WHERE tour_id IN ({t})')
            psql('package_booking_db', f'DELETE FROM tours WHERE id IN ({t})')
        org_cleanup.cleanup_test_orgs(orgs, [e for e, _ in u.values()])
    failed = [n for n, ok in co.results if not ok]
    print(f'\n{len(co.results) - len(failed)}/{len(co.results)} checks passed')
    if failed:
        sys.exit('FAILED: ' + ', '.join(failed))


if __name__ == '__main__':
    main()
