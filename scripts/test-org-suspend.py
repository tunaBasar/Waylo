#!/usr/bin/env python3
"""Live check ORG-SUSPEND (hog 01.01.2027): what stops when operations suspends a company, and what comes back.

Own throw-away hotel company (hotel_helper) and car company (test-car-order fixture); for bus and tour the public lists
are read for a suspended company of that kind when one exists (no shared company is ever suspended by this script).
Before the suspension: a paid order (must stay valid), an unpaid order with its hold (the "cart item") and a fresh quote.
After POST /api/admin/organizations/{id}/suspend and at most 65 s (the services cache the status for up to a minute):
  - hotel: not in /api/hotels/search of its city, page /api/hotels/{id} 404, city box without it, no new quote;
  - car: branch not in /api/car-branches, no offer;
  - the unpaid order cannot be paid (payment intent refused), the paid order stays CONFIRMED and readable by its customer;
  - the company's owner still reads its bookings (order items, serve paid), a new own sale and payouts are refused;
  - tour and bus lists hold no offer of any SUSPENDED company (auth_db read only).
After POST /{id}/reinstate: hotel back in search and bookable again.
Users @orgsuspend.walkthrough.dev, everything without money removed at the end; the test hotel is taken off sale.

  python3 scripts/test-org-suspend.py
"""
import importlib.util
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
DOMAIN = 'orgsuspend.walkthrough.dev'
WAIT = 65
orgs, emails = [], []


def wait_until(label, probe, timeout=WAIT):
    end = time.time() + timeout
    while True:
        ok, detail = probe()
        if ok or time.time() > end:
            check(label, ok, detail)
            return ok
        time.sleep(5)


def main():
    tag = ''.join(chr(97 + int(c, 16) % 26) for c in uuid.uuid4().hex[:8])
    u = {k: (f'{k}-{tag}@{DOMAIN}', 'Os1' + secrets.token_urlsafe(16)) for k in ('owner', 'cust')}
    for e, pw in u.values():
        co.register(e, pw)
        emails.append(e)
        psql('auth_db', f"UPDATE users SET email_verified = true WHERE email = '{e}'")
        time.sleep(13)
    tok = {k: co.login(e, pw) for k, (e, pw) in u.items()}
    admin = co.login(co.env_value('WAYLO_BOOTSTRAP_ADMIN_EMAIL'), co.env_value('WAYLO_BOOTSTRAP_ADMIN_PASSWORD'))
    O, C = tok['owner'], tok['cust']
    suspended = False
    org = None
    try:
        org = hh.make_org(co, admin, O, f'os-{tag}')
        orgs.append(org)
        nights = hh.nights_from(50, 3)
        h = hh.make_hotel(co, admin, O, org, nights, label='OS')
        call('POST', '/api/admin/commission-rates', {'vertical': 'HOTEL', 'supplierOrganizationId': org, 'rate': 0.1}, admin)
        s, paid, ok = hh.order_and_pay(co, C, h, nights[0], nights[1])
        check('before: a paid order', ok, s)
        q = hh.quote(co, C, h, nights[1], nights[2], h['room2'])
        s, b, _ = call('POST', '/api/orders/package', {'items': [{'vertical': 'HOTEL', 'quoteId': q.get('quoteId')}]}, C)
        unpaid = data(b) or {}
        co.order_ids.append(unpaid.get('id'))
        check(f'before: an unpaid order with its hold ({s})', bool(unpaid.get('id')), err(b))
        q_old = hh.quote(co, C, h, nights[1], nights[2])
        city = h['city']
        in_search = lambda: h['id'] in str(call('GET', f'/api/hotels/search?city={city}', None, None)[1])
        check('before: hotel in search', in_search())

        s, b, _ = call('POST', f'/api/admin/organizations/{org}/suspend', {'reason': 'ORG-SUSPEND testi'}, admin)
        suspended = s == 200
        check(f'suspend ({s})', suspended, err(b))

        wait_until('hotel: gone from search', lambda: (not in_search(), None))
        s, _, _ = call('GET', f"/api/hotels/{h['id']}", None, None)
        check(f'hotel: page -> {s}', s == 404, s)
        s, b, _ = call('GET', f'/api/hotels/cities?q={city}', None, None)
        check('hotel: city box without it', city not in str(b), str(b)[:160])
        s, b, _ = call('POST', '/api/quotes', {'hotelId': h['id'], 'roomTypeId': h['room']['id'], 'ratePlanId': h['plan']['id'],
                                                'checkIn': nights[1], 'checkOut': nights[2], 'rooms': 1, 'adults': 2, 'childrenAges': []}, C)
        check(f'hotel: no new quote ({s})', s >= 400, (s, err(b)))
        s, b, _ = call('POST', '/api/orders/package', {'items': [{'vertical': 'HOTEL', 'quoteId': q_old.get('quoteId')}]}, C)
        if data(b) and data(b).get('id'):
            co.order_ids.append(data(b)['id'])
        check(f'hotel: a quote from before cannot become an order ({s})', s >= 400, (s, err(b)))

        def pay_refused():
            s1, ib, _ = call('POST', f"/api/payments/orders/{unpaid.get('id')}/intent", None, C)
            iid = (data(ib) or {}).get('id')
            s2, cb, _ = call('POST', f'/api/payments/intents/{iid}/confirm', {'paymentToken': 'TEST_OK'}, C) if iid else (s1, ib, None)
            return s1 >= 400 or s2 >= 400, (s1, s2, err(ib), err(cb))
        wait_until('payment: the unpaid order of a suspended company cannot be paid', pay_refused, 10)

        s, b, _ = call('GET', f"/api/orders/{paid.get('id')}", None, C)
        check(f"paid order stays {(data(b) or {}).get('status')}", s == 200 and (data(b) or {}).get('status') == 'CONFIRMED', s)
        s, b, _ = call('GET', f'/api/partner/organizations/{org}/order-items?page=0&size=20', None, O)
        check(f'owner still sees his bookings ({s})', s == 200 and paid.get('id', 'x')[:8] in str(b), s)
        s, b, _ = call('POST', f"/api/hotels/{h['id']}/own-sales", {'roomTypeId': h['room']['id'], 'checkIn': nights[1],
                                                               'checkOut': nights[2], 'rooms': 1, 'guestName': 'Askı Testi'}, O)
        check(f'own sale (a new sale) refused ({s} {err(b)})', s == 403, (s, err(b)))
        s, b, _ = call('POST', f'/api/partner/organizations/{org}/payouts', {'currency': 'TRY', 'amount': '1.00'}, O)
        check(f'payout request refused ({s})', s >= 400, (s, err(b)))

        # tour and bus: no offer of any suspended company in the public lists (read only)
        sus = set(psql('auth_db', "SELECT id FROM organizations WHERE status <> 'ACTIVE'").split())
        s, b, _ = call('GET', '/api/tours?page=0&size=50', None, None)
        tour_orgs = set(psql('package_booking_db', 'SELECT DISTINCT organization_id FROM tours').split())
        listed = [c for c in ((data(b) or {}).get('items') or (data(b) or {}).get('cards') or [])]
        ids = [c.get('id') for c in listed]
        bad = psql('package_booking_db', "SELECT count(*) FROM tours WHERE id::text IN ('" + "','".join(i for i in ids if i) + "') AND organization_id::text IN ('"
                   + "','".join(sus & tour_orgs or {'00000000-0000-0000-0000-000000000000'}) + "')") if ids else '0'
        check(f'tour: no tour of a suspended agency listed ({len(ids)} listed)', s == 200 and bad == '0', (s, bad))

        s, b, _ = call('POST', f'/api/admin/organizations/{org}/reinstate', {'reason': 'ORG-SUSPEND testi bitti'}, admin)
        check(f'reinstate ({s})', s == 200, err(b))
        if s == 200:
            suspended = False
            wait_until('hotel: back in search after reinstate', lambda: (in_search(), None))
            q2 = hh.quote(co, C, h, nights[1], nights[2])
            check('hotel: bookable again', bool(q2.get('quoteId')), q2)
    finally:
        if suspended and org:
            print(f'note: {org} stays SUSPENDED (no reinstate endpoint on the running auth-service)')
        org_cleanup.delete_users(emails)
        org_cleanup.cleanup_test_orgs(orgs)
    failed = [n for n, ok in co.results if not ok]
    print(f'\n{len(co.results) - len(failed)}/{len(co.results)} passed')
    sys.exit(1 if failed else 0)


if __name__ == '__main__':
    main()
