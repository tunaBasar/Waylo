#!/usr/bin/env python3
"""Live check of D150 "Otel otel" (docs/contracts/HOTEL-EARNINGS-0150.md) against Kazançlar and the admin month end.

For the demo chain (the hotel company with most hotels, owner seed-otel-<tag>@waylo.test, SEED_HOTEL_NETWORK_PASSWORD) and
for an own one-hotel company, for December, January and February:
  - the rows of GET /earnings/by-hotel add up to its total row, to the kuruş;
  - the total equals Kazançlar (GET /earnings, from = 1st, to = last day): net = held + released, refunded, stopaj, and
    brüt / komisyon of the rows not refunded;
  - each hotel row equals Kazançlar filtered to that hotel (?hotelId=);
  - every item of the admin month end detail (released in the month, Istanbul) has the same sales, commission, stopaj and net
    as its Kazançlar row, and the month end row is the sum of its items (the two views date differently: Kazançlar and
    "Otel otel" by the day the money was held, the month end by the day it was released);
  - the CSV has the same numbers;
  - an Otel müdürü of one hotel sees only that hotel (equal to the owner's row), Kazançlar 403; Otel personeli 403 on all.
The own company gets a partly refunded order (two rooms, one cancelled with a refund) and a cancelled non-refundable night
(the company keeps its share). Throw-away users @hotelearnings.walkthrough.dev; the grants on the demo chain, the users and
what has no money are removed at the end (paid orders and their money rows stay, as in the other scripts).

  python3 scripts/test-hotel-earnings.py
"""
import calendar
import csv
import datetime
import importlib.util
import io
import pathlib
import secrets
import sys
import time
import uuid
from decimal import Decimal

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import hotel_helper as hh  # noqa: E402
import org_cleanup  # noqa: E402

_spec = importlib.util.spec_from_file_location('car_base', HERE / 'test-car-order.py')
co = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(co)
call, check, psql, data, err = co.call, co.check, co.psql, co.data, co.err
DOMAIN = 'hotelearnings.walkthrough.dev'
MONTHS = ('2026-12', '2027-01', '2027-02')
orgs, emails = [], []


def D(v):
    return Decimal(str(v if v not in (None, '') else 0)).quantize(Decimal('0.01'))


def month_range(m):
    y, mo = map(int, m.split('-'))
    return f'{m}-01', f'{m}-{calendar.monthrange(y, mo)[1]:02d}'


def by_hotel(org, m, tok):
    return call('GET', f'/api/partner/organizations/{org}/earnings/by-hotel?month={m}', None, tok)


def earnings(org, frm, to, tok, hotel=None):
    q = f'?from={frm}&to={to}' + (f'&hotelId={hotel}' if hotel else '')
    return call('GET', f'/api/partner/organizations/{org}/earnings{q}', None, tok)


def kaz_totals(k):
    """Kazançlar in the terms of a by-hotel row (one currency)."""
    out = {}
    for t in k['totalsByCurrency']:
        cur = t['currency']
        rows = [r for r in k['items'] if (r.get('currency') or k.get('currency') or cur) == cur]
        live = [r for r in rows if r['escrowState'] != 'REFUNDED']
        out[cur] = {'net': D(t['held']) + D(t['released']), 'refunded': D(t['refunded']),
                    'withholding': D(t.get('totalWithholdingTax')), 'gross': sum((D(r['gross']) for r in live), Decimal('0.00')),
                    'commission': sum((D(r['commission']) for r in live), Decimal('0.00')), 'items': len(rows)}
    return out


def row_terms(r):
    return {'net': D(r['net']), 'refunded': D(r['refunded']), 'withholding': D(r['withholding']), 'gross': D(r['gross']),
            'commission': D(r['commission']), 'items': r['items']}


def compare_org(label, org, owner, admin, manager=None, manager_hotel=None, staff=None):
    for m in MONTHS:
        frm, to = month_range(m)
        s, b, _ = by_hotel(org, m, owner)
        check(f'{label} {m}: owner reads Otel otel ({s})', s == 200, (s, err(b)))
        r = data(b) or {'rows': [], 'totals': []}
        s, kb, _ = earnings(org, frm, to, owner)
        check(f'{label} {m}: owner reads Kazançlar ({s})', s == 200, (s, err(kb)))
        k = data(kb) or {'totalsByCurrency': [], 'items': []}
        kt = kaz_totals(k)
        tot = {t['currency']: row_terms(t) for t in r['totals']}
        check(f'{label} {m}: same currencies as Kazançlar {sorted(kt)}', sorted(kt) == sorted(tot), (sorted(kt), sorted(tot)))
        for cur, t in tot.items():
            rows = [row_terms(x) for x in r['rows'] if x['currency'] == cur]
            summed = {f: sum((x[f] for x in rows), Decimal('0.00') if f != 'items' else 0) for f in t}
            check(f'{label} {m} {cur}: hotels add up to the total {t["net"]}', summed == t, (summed, t))
            check(f'{label} {m} {cur}: total = Kazançlar (net {kt.get(cur, {}).get("net")})', kt.get(cur) == t, (kt.get(cur), t))
            check(f'{label} {m} {cur}: brüt - komisyon - stopaj = net', t['gross'] - t['commission'] - t['withholding'] == t['net'],
                  t)
        for x in r['rows']:
            if not x['hotelId']:
                continue
            s, hb, _ = earnings(org, frm, to, owner, x['hotelId'])
            one = kaz_totals(data(hb) or {'totalsByCurrency': [], 'items': []}).get(x['currency'])
            check(f'{label} {m}: {x["hotelName"]} = Kazançlar filtered to it ({x["net"]})', s == 200 and one == row_terms(x), (s, one, x))
        # the admin month end, item by item
        s, db, _ = call('GET', f'/api/admin/month-end/detail?month={m}&organizationId={org}', None, admin)
        check(f'{label} {m}: admin month end detail ({s})', s == 200, (s, err(db)))
        items = (data(db) or {}).get('items') or []
        y, mo = map(int, m.split('-'))
        wide_from = (datetime.date(y, mo, 1) - datetime.timedelta(days=200)).isoformat()
        s, wb, _ = earnings(org, wide_from, to, owner)
        by_item = {r_['orderItemId']: r_ for r_ in (data(wb) or {}).get('items') or []}
        bad = []
        for it in items:
            kr = by_item.get(it['orderItemId'])
            if kr is None:
                bad.append(('missing in Kazançlar', it['orderItemId']))
                continue
            if it.get('settlementReason') in ('CANCEL_OPEN_TICKET', 'TICKETING'):
                continue
            mine = (D(kr['commission']), D(kr.get('withholdingTaxAmount')), D(kr['partnerNet']))
            theirs = (D(it['commission']), D(it['withholding']), D(it['net']))
            if mine != theirs or (D(kr['gross']) != D(it['sales']) and kr['escrowState'] != 'REFUNDED'):
                bad.append((it['orderItemId'], mine, D(kr['gross']), theirs, D(it['sales'])))
        check(f'{label} {m}: {len(items)} month end item(s) = their Kazançlar rows', not bad, bad[:3])
        s, mb, _ = call('GET', f'/api/admin/month-end?month={m}', None, admin)
        mrows = [x for x in ((data(mb) or {}).get('rows') or []) if x['organizationId'] == org]
        for mr in mrows:
            its = [i for i in items if i['currency'] == mr['currency'] and i.get('settlementReason') not in ('CANCEL_OPEN_TICKET', 'TICKETING')]
            sums = tuple(sum((D(i[f]) for i in its), Decimal('0.00')) for f in ('sales', 'commission', 'withholding'))
            check(f'{label} {m} {mr["currency"]}: month end row = sum of its items {sums}',
                  sums == (D(mr['sales']), D(mr['commission']), D(mr['withholding'])), (sums, mr))
        # CSV: the total line carries the JSON numbers
        s, cb, _ = call('GET', f'/api/partner/organizations/{org}/earnings/by-hotel.csv?month={m}', None, owner)
        lines = list(csv.reader(io.StringIO(cb.decode('utf-8-sig') if isinstance(cb, (bytes, bytearray)) else ''), delimiter=';'))
        ok = s == 200 and lines and lines[0][:2] == ['Ay', 'Otel']
        for t in r['totals']:
            tl = [ln for ln in lines if len(ln) > 9 and ln[1] == 'Toplam' and ln[2] == t['currency']]
            ok = ok and bool(tl) and [D(v.replace(',', '.')) for v in tl[0][5:10]] == [D(t[f]) for f in
                                                                                    ('gross', 'commission', 'withholding', 'net', 'refunded')]
        check(f'{label} {m}: CSV total line = JSON ({len(lines)} lines)', ok, (s, lines[-1:] if lines else cb[:120]))

        if manager:
            s, mb2, _ = by_hotel(org, m, manager)
            mr = data(mb2) or {}
            own = [x for x in r['rows'] if x['hotelId'] == manager_hotel]
            check(f'{label} {m}: Otel müdürü sees only his hotel ({s})',
                  s == 200 and mr.get('allHotels') is False and all(x['hotelId'] == manager_hotel for x in mr.get('rows', []))
                  and [row_terms(x) for x in mr.get('rows', [])] == [row_terms(x) for x in own], (s, mr, own))
            s, _, _ = earnings(org, frm, to, manager)
            check(f'{label} {m}: Otel müdürü gets no Kazançlar ({s})', s == 403, s)
        if staff:
            for p in (f'/earnings/by-hotel?month={m}', f'/earnings/by-hotel.csv?month={m}', f'/earnings?from={frm}&to={to}'):
                s, _, _ = call('GET', f'/api/partner/organizations/{org}{p}', None, staff)
                check(f'{label} {m}: Otel personeli {p.split("?")[0]} -> {s}', s == 403, s)


def main():
    tag = ''.join(chr(97 + int(c, 16) % 26) for c in uuid.uuid4().hex[:8])
    u = {k: (f'{k}-{tag}@{DOMAIN}', 'He1' + secrets.token_urlsafe(16)) for k in ('owner', 'cust', 'mgr', 'staff')}
    for e, pw in u.values():
        co.register(e, pw)
        emails.append(e)
        psql('auth_db', f"UPDATE users SET email_verified = true WHERE email = '{e}'")
        time.sleep(13)  # the register rate limit of the gateway
    tok = {k: co.login(e, pw) for k, (e, pw) in u.items()}
    admin = co.login(co.env_value('WAYLO_BOOTSTRAP_ADMIN_EMAIL'), co.env_value('WAYLO_BOOTSTRAP_ADMIN_PASSWORD'))
    try:
        # ---- own one-hotel company: partly refunded order and a cancelled non-refundable night
        O, C = tok['owner'], tok['cust']
        org = hh.make_org(co, admin, O, f'he-{tag}')
        orgs.append(org)
        nights = hh.nights_from(45, 1)
        h = hh.make_hotel(co, admin, O, org, nights, label='HE')
        call('POST', '/api/admin/commission-rates', {'vertical': 'HOTEL', 'supplierOrganizationId': org, 'rate': 0.1000}, admin)
        nr = data(call('POST', f"/api/hotels/{h['id']}/rate-plans", {'code': 'HE_NR', 'name': 'HE non refundable', 'mealPlan': 'BREAKFAST',
                                                                     'cancellationPolicy': 'NON_REFUNDABLE'}, O))
        call('PUT', f"/api/hotels/{h['id']}/rates", {'items': [
            {'roomTypeId': h['room']['id'], 'ratePlanId': nr['id'], 'stayDate': n, 'occupancy': 2, 'currency': 'TRY', 'amount': 1234.57}
            for n in nights]}, O)
        out = hh.next_day(nights[0])
        q1, q2 = hh.quote(co, C, h, nights[0], out), hh.quote(co, C, h, nights[0], out, h['room2'])
        s, b, _ = call('POST', '/api/orders/package', {'items': [{'vertical': 'HOTEL', 'quoteId': q1.get('quoteId')},
                                                                 {'vertical': 'HOTEL', 'quoteId': q2.get('quoteId')}]}, C)
        o = data(b) or {}
        co.order_ids.append(o.get('id'))
        ib = data(call('POST', f"/api/payments/orders/{o.get('id')}/intent", None, C)) or {}
        ps, _, _ = call('POST', f"/api/payments/intents/{ib.get('id')}/confirm", {'paymentToken': 'TEST_OK'}, C)
        check('fixture: two-room order paid', ps == 200 and len(o.get('items') or []) == 2, (s, ps, err(b)))
        item2 = (o.get('items') or [{}, {}])[1].get('id')
        s, b, _ = call('POST', f"/api/orders/{o.get('id')}/items/{item2}/cancel", {}, C)
        check(f'fixture: one room cancelled with a refund (partial refund of the order) ({s})', s == 200, (s, err(b)))
        qn = data(call('POST', '/api/quotes', {'hotelId': h['id'], 'roomTypeId': h['room']['id'], 'ratePlanId': nr['id'],
                                               'checkIn': nights[0], 'checkOut': out, 'rooms': 1, 'adults': 2, 'childrenAges': []}, C)) or {}
        s, b, _ = call('POST', '/api/orders/package', {'items': [{'vertical': 'HOTEL', 'quoteId': qn.get('quoteId')}]}, C)
        on = data(b) or {}
        co.order_ids.append(on.get('id'))
        ib = data(call('POST', f"/api/payments/orders/{on.get('id')}/intent", None, C)) or {}
        call('POST', f"/api/payments/intents/{ib.get('id')}/confirm", {'paymentToken': 'TEST_OK'}, C)
        s, b, _ = call('POST', f"/api/orders/{on.get('id')}/cancel", None, C)
        check(f'fixture: non-refundable night cancelled ({s})', s == 200, (s, err(b)))
        states = psql('payment_db', f"SELECT string_agg(status || ':' || coalesce(settlement_reason, '-'), ',' ORDER BY status) "
                                    f"FROM escrow_items WHERE supplier_organization_id = '{org}'")
        check(f'fixture: money rows {states}', 'REFUNDED' in states and 'CANCEL_NO_REFUND' in states and 'HELD' in states, states)
        call('POST', f'/api/organizations/{org}/role-grants', {'email': u['staff'][0], 'role': 'HOTEL_STAFF', 'hotelId': h['id']}, O)
        print('\n=== own one-hotel company ===')
        compare_org('one hotel', org, O, admin, staff=tok['staff'])

        # ---- demo chain: most hotels of a seeded chain
        pw = co.env_value('SEED_HOTEL_NETWORK_PASSWORD')
        chain = psql('hotel_db', "SELECT organization_id FROM hotels GROUP BY 1 ORDER BY count(*) DESC").split('\n')
        owners = {}
        for cand in chain[:6]:
            email = psql('auth_db', f"SELECT u.email FROM users u JOIN organization_memberships m ON m.user_id = u.id "
                                    f"JOIN role_assignments r ON r.membership_id = m.id WHERE r.organization_id = '{cand}' "
                                    f"AND r.role = 'ORGANIZATION_OWNER' AND u.email LIKE 'seed-otel-%@waylo.test' LIMIT 1")
            if email:
                owners[cand] = email
                break
        check(f'demo chain found {list(owners.values())}', bool(owners) and bool(pw), chain[:3])
        if owners:
            corg, cmail = next(iter(owners.items()))
            CO = co.login(cmail, pw)
            hotel = psql('payment_db', f"SELECT order_item_id FROM escrow_items WHERE supplier_organization_id = '{corg}' LIMIT 1")
            mh = psql('package_booking_db', f"SELECT hotel_id FROM order_items WHERE id = '{hotel}'") if hotel else ''
            mh = mh or psql('hotel_db', f"SELECT id FROM hotels WHERE organization_id = '{corg}' LIMIT 1")
            for who, role in (('mgr', 'HOTEL_MANAGER'), ('staff', 'HOTEL_STAFF')):
                s, b, _ = call('POST', f'/api/organizations/{corg}/role-grants', {'email': u[who][0], 'role': role, 'hotelId': mh}, CO)
                check(f'fixture: {role} on one demo hotel ({s})', s in (200, 201), (s, err(b)))
            print('\n=== demo chain ===')
            compare_org('chain', corg, CO, admin, manager=tok['mgr'], manager_hotel=mh, staff=tok['staff'])
    finally:
        org_cleanup.delete_users(emails)  # also their grants and memberships on the demo chain
        org_cleanup.cleanup_test_orgs(orgs)
    failed = [n for n, ok in co.results if not ok]
    print(f'\n{len(co.results) - len(failed)}/{len(co.results)} passed')
    sys.exit(1 if failed else 0)


if __name__ == '__main__':
    main()
