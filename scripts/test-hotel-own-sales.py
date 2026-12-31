#!/usr/bin/env python3
"""Live acceptance of DECISIONS-3112-CONTRACT.md 4.1 to 4.3 (rooms sold by the hotel, bulk prices, reports).
CANLI-KONTROL-51 rows 4.1 to 4.3.

  4.1 own sale lowers availability on every night, is refused with the first missing day, never below what Waylo sold,
      last room race: one Waylo order and one own sale for the same last room, exactly one wins (10 rounds),
      the inventory automation (a new allotment) does not erase it, take back gives the room back
  4.2 bulk price over two hotels of one chain: preview numbers, apply, undo; undo refused after a newer change;
      a hotel of another organization is refused
  4.3 report of the month equals the stored rows (Waylo nights, own nights, available nights), CSV with ; and a BOM
Money rule for every Waylo order of the run.

  python3 scripts/test-hotel-own-sales.py
"""
import concurrent.futures
import datetime
import importlib.util
import pathlib
import secrets
import sys
import time
import uuid
from decimal import Decimal

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import hotel_helper as hh  # noqa: E402
import money_check  # noqa: E402
import org_cleanup  # noqa: E402

_spec = importlib.util.spec_from_file_location('car_base', HERE / 'test-car-order.py')
co = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(co)
call, check, psql, data, err = co.call, co.check, co.psql, co.data, co.err

hotel_orgs = []


def users():
    tag = uuid.uuid4().hex[:8]
    u = {k: (f'own-{k}-{tag}@example.test', 'Ow1' + secrets.token_urlsafe(16)) for k in ('partner', 'other', 'cust')}
    for e, pw in u.values():
        co.register(e, pw)
        psql('auth_db', f"UPDATE users SET email_verified = true WHERE email = '{e}'")
        co.created_emails.append(e) if e not in co.created_emails else None
        time.sleep(13)
    t = {k: co.login(e, pw) for k, (e, pw) in u.items()}
    t['admin'] = co.login(co.env_value('WAYLO_BOOTSTRAP_ADMIN_EMAIL'), co.env_value('WAYLO_BOOTSTRAP_ADMIN_PASSWORD'))
    return t


def own_sale(tok, h, check_in, check_out, rooms=1, room=None, guest='Test Misafir'):
    return call('POST', f"/api/hotels/{h['id']}/own-sales", {'roomTypeId': (room or h['room'])['id'], 'checkIn': check_in,
                                                              'checkOut': check_out, 'rooms': rooms, 'guestName': guest,
                                                              'note': 'acceptance'}, tok)


def part_own_sales(t, h):
    print('\n=== 4.1 own sales ===')
    n = h['nights']
    a0 = hh.available(co, h['id'], h['room']['id'], n[0])
    s, b, _ = own_sale(t['partner'], h, n[0], n[2], rooms=2)
    sale = data(b) or {}
    check('own sale of 2 rooms over 2 nights is created', s in (200, 201) and sale.get('rooms') == 2, (s, err(b)))
    check('availability drops by 2 on both nights', hh.available(co, h['id'], h['room']['id'], n[0]) == a0 - 2
          and hh.available(co, h['id'], h['room']['id'], n[1]) == a0 - 2,
          [hh.available(co, h['id'], h['room']['id'], x) for x in n[:2]])
    # the third night has 1 room left after a close: the sale over three nights names that day and changes nothing
    call('PUT', f"/api/hotels/{h['id']}/inventory", {'items': [{'roomTypeId': h['room']['id'], 'stayDate': n[2], 'allotment': 1,
                                                                'expectedVersion': None}], 'reason': 'acceptance'}, t['partner'])
    before = [hh.available(co, h['id'], h['room']['id'], x) for x in n[:3]]
    s, b, _ = own_sale(t['partner'], h, n[0], n[3], rooms=2)
    check('a sale with a missing day is refused with that day (OWN_SALE_NO_ROOM)', s == 422 and err(b) == 'OWN_SALE_NO_ROOM'
          and n[2] in str((b or {}).get('message')), (s, err(b), (b or {}).get('message')))
    check('the refused sale is atomic, no night changed', before == [hh.available(co, h['id'], h['room']['id'], x) for x in n[:3]])
    s, b, _ = own_sale(t['other'], h, n[0], n[1])
    check('a user of another organization cannot record an own sale', s in (403, 404), s)
    # Waylo sells 1 of the 3 free rooms, then the hotel may sell 2 more but not 3
    s, o, paid = hh.order_and_pay(co, t['cust'], h, n[0], n[1])
    check('Waylo order on the first night paid', paid, s)
    free = hh.available(co, h['id'], h['room']['id'], n[0])
    s, b, _ = own_sale(t['partner'], h, n[0], n[1], rooms=free + 1)
    check('own sale never goes below what Waylo sold', s == 422 and err(b) == 'OWN_SALE_NO_ROOM', (s, err(b), free))
    # inventory automation: a new allotment keeps the own sale in the count
    call('PUT', f"/api/hotels/{h['id']}/inventory", {'items': [{'roomTypeId': h['room']['id'], 'stayDate': n[1], 'allotment': 6,
                                                                'expectedVersion': None}], 'reason': 'acceptance'}, t['partner'])
    check('a new allotment does not erase the own sale (6 - 2 = 4)', hh.available(co, h['id'], h['room']['id'], n[1]) == 4,
          hh.available(co, h['id'], h['room']['id'], n[1]))
    lst = data(call('GET', f"/api/hotels/{h['id']}/own-sales?from={n[0]}&to={n[3]}", token=t['partner'])) or []
    check('the list shows the sale with who and when', any(x.get('id') == sale.get('id') and x.get('createdBy') and x.get('createdAt')
                                                         for x in lst), len(lst))
    s, b, _ = call('POST', f"/api/hotels/{h['id']}/own-sales/{sale.get('id')}/cancel", None, t['partner'])
    check('take back is 200', s == 200 and (data(b) or {}).get('cancelledAt'), (s, err(b)))
    check('take back gives the rooms back (4 + 2 = 6)', hh.available(co, h['id'], h['room']['id'], n[1]) == 6)
    s, b, _ = call('POST', f"/api/hotels/{h['id']}/own-sales/{sale.get('id')}/cancel", None, t['partner'])
    check('a second take back: OWN_SALE_ALREADY_CANCELLED', s == 409 and err(b) == 'OWN_SALE_ALREADY_CANCELLED', (s, err(b)))
    if o.get('id'):
        ok, line = money_check.order(t['admin'], o['id'])
        check('money rule after the Waylo order', ok, line)


def part_race(t, h):
    print('\n=== 4.1 last room race: Waylo order against own sale, 10 rounds ===')
    room = h['room2']
    bad = []
    for i, night in enumerate(h['nights'][4:14]):
        call('PUT', f"/api/hotels/{h['id']}/inventory", {'items': [{'roomTypeId': room['id'], 'stayDate': night, 'allotment': 1,
                                                                    'expectedVersion': None}], 'reason': 'race'}, t['partner'])
        q = hh.quote(co, t['cust'], h, night, hh.next_day(night), room)
        with concurrent.futures.ThreadPoolExecutor(2) as ex:
            fo = ex.submit(call, 'POST', '/api/orders/package', {'items': [{'vertical': 'HOTEL', 'quoteId': q.get('quoteId')}]}, t['cust'])
            fs = ex.submit(own_sale, t['partner'], h, night, hh.next_day(night), 1, room)
            so, bo, _ = fo.result()
            ss, bs, _ = fs.result()
        if (data(bo) or {}).get('id'):
            co.order_ids.append(data(bo)['id'])
        wins = int(so == 201) + int(ss in (200, 201))
        left = hh.available(co, h['id'], room['id'], night)
        if wins != 1 or left != 0:
            bad.append((night, so, err(bo), ss, err(bs), left))
    check('every round: exactly one of order and own sale wins, availability ends at 0', not bad, bad)


def part_bulk(t, h1, h2, foreign):
    print('\n=== 4.2 bulk prices over a chain ===')
    n = h1['nights']
    body = {'hotelIds': [h1['id'], h2['id']], 'roomTypeIds': [], 'ratePlanIds': [], 'from': n[0], 'to': n[2],
            'weekdays': [1, 2, 3, 4, 5, 6, 7], 'action': 'PERCENT_UP', 'value': 10, 'rounding': 5}
    P = f"/api/partner/organizations/{h1['org']}/hotel-bulk-prices"
    s, b, _ = call('POST', P + '/preview', body, t['partner'])
    p = data(b) or {}
    # 2 hotels x 2 room types x 3 dates = 12 room nights (one rate plan, so 12 prices), all at 1000: +10 % = 1100
    check('preview: 12 room nights, 12 prices, 1000 to 1100, applicable', s == 200 and p.get('nights') == 12 and p.get('rows') == 12
          and Decimal(str(p.get('oldMin'))) == 1000 and Decimal(str(p.get('newMax'))) == 1100 and p.get('applicable') is True, p)
    s, b, _ = call('POST', P, body, t['partner'])
    op = data(b) or {}
    check('apply: 12 rows changed', s in (200, 201) and op.get('changedRows') == 12, (s, err(b), op.get('changedRows')))
    price = psql('hotel_db', f"SELECT amount FROM daily_rates WHERE hotel_id='{h2['id']}' AND room_type_id='{h2['room']['id']}' "
                             f"AND stay_date='{n[1]}'")
    check('the new price is stored in the second hotel', Decimal(price or '0') == 1100, price)
    s, b, _ = call('POST', f"{P}/{op.get('id')}/undo", None, t['partner'])
    check('undo as a whole', s == 200, (s, err(b)))
    check('undo restored the old price', Decimal(psql('hotel_db', f"SELECT amount FROM daily_rates WHERE hotel_id='{h2['id']}' "
                                                                  f"AND room_type_id='{h2['room']['id']}' AND stay_date='{n[1]}'") or '0') == 1000)
    s, b, _ = call('POST', f"{P}/{op.get('id')}/undo", None, t['partner'])
    check('second undo: BULK_PRICE_ALREADY_UNDONE', s == 409 and err(b) == 'BULK_PRICE_ALREADY_UNDONE', (s, err(b)))
    s, b, _ = call('POST', P, dict(body, action='AMOUNT_UP', value=50, rounding=0), t['partner'])
    op2 = data(b) or {}
    call('PUT', f"/api/hotels/{h1['id']}/rates", {'items': [{'roomTypeId': h1['room']['id'], 'ratePlanId': h1['plan']['id'],
                                                             'stayDate': n[0], 'occupancy': 2, 'currency': 'TRY', 'amount': 777}]},
         t['partner'])
    s, b, _ = call('POST', f"{P}/{op2.get('id')}/undo", None, t['partner'])
    check('undo after a newer change on the same nights is refused (BULK_PRICE_CHANGED_SINCE)',
          s == 409 and err(b) == 'BULK_PRICE_CHANGED_SINCE', (s, err(b)))
    check('the refused undo kept the newer price 777', Decimal(psql('hotel_db', f"SELECT amount FROM daily_rates WHERE hotel_id='{h1['id']}' "
          f"AND room_type_id='{h1['room']['id']}' AND stay_date='{n[0]}'") or '0') == 777)
    s, b, _ = call('POST', P + '/preview', dict(body, hotelIds=[h1['id'], foreign['id']]), t['partner'])
    check('a hotel of another organization is refused', s in (403, 404, 422), (s, err(b)))
    s, b, _ = call('POST', P + '/preview', dict(body, action='SET', value=0.5, rounding=0), t['partner'])
    w = [x.get('code') for x in ((data(b) or {}).get('warnings') or [])]
    check('a price below 1 is a blocking warning', 'BELOW_ONE' in w and (data(b) or {}).get('applicable') is False, w)
    lst = data(call('GET', P, token=t['partner'])) or []
    check('history lists both operations', {op.get('id'), op2.get('id')} <= {x.get('id') for x in lst}, len(lst))


def part_report(t, h1, h2):
    print('\n=== 4.3 report against the stored rows ===')
    month = h1['nights'][0][:7]
    first = datetime.date.fromisoformat(month + '-01')
    nxt = (first.replace(day=28) + datetime.timedelta(days=4)).replace(day=1)
    ids = f"'{h1['id']}','{h2['id']}'"
    own_sale(t['partner'], h1, h1['nights'][2], h1['nights'][3], rooms=1)
    rng = f"stay_date >= '{first}' AND stay_date < '{nxt}' AND hotel_id IN ({ids})"
    avail = int(psql('hotel_db', f'SELECT coalesce(sum(greatest(allotment - out_of_service, 0)), 0) FROM daily_inventory WHERE {rng}') or 0)
    own = int(psql('hotel_db', f"SELECT coalesce(sum(s.rooms * (least(s.check_out, '{nxt}'::date) - greatest(s.check_in, '{first}'::date))), 0) "
                               f"FROM hotel_own_sales s WHERE s.cancelled_at IS NULL AND s.hotel_id IN ({ids}) "
                               f"AND s.check_in < '{nxt}' AND s.check_out > '{first}'") or 0)
    waylo = int(psql('hotel_db', f"SELECT coalesce(sum(h.rooms * (least(h.check_out, '{nxt}'::date) - greatest(h.check_in, '{first}'::date))), 0) "
                                 f"FROM hotel_holds h WHERE h.status = 'CONFIRMED' AND h.hotel_id IN ({ids}) "
                                 f"AND h.check_in < '{nxt}' AND h.check_out > '{first}'") or 0)
    s, b, _ = call('GET', f"/api/partner/organizations/{h1['org']}/hotel-reports?month={month}", token=t['partner'])
    r = data(b) or {}
    check('chain report is 200 with both hotels', s == 200 and set(r.get('hotelIds') or []) == {h1['id'], h2['id']}, (s, err(b)))
    check('available nights equal the inventory rows', r.get('availableNights') == avail, (r.get('availableNights'), avail))
    check('own sold nights equal the own sale rows', r.get('ownSoldNights') == own, (r.get('ownSoldNights'), own))
    check('Waylo sold nights equal the confirmed holds', r.get('wayloSoldNights') == waylo, (r.get('wayloSoldNights'), waylo))
    check('sold = Waylo + own', r.get('soldNights') == waylo + own, r.get('soldNights'))
    if avail:
        occ = (Decimal(waylo + own) * 100 / avail).quantize(Decimal('0.1'))
        check('occupancy = sold / available', abs(Decimal(str(r.get('occupancyPercent') or 0)) - occ) <= Decimal('0.1'),
              (r.get('occupancyPercent'), occ))
    s, b, _ = call('GET', f"/api/partner/organizations/{h1['org']}/hotel-reports?month={month}&hotelId={h1['id']}", token=t['partner'])
    check('single hotel report is 200', s == 200 and (data(b) or {}).get('hotelIds') == [h1['id']], (s, err(b)))
    s, b, _ = call('GET', f"/api/partner/organizations/{h1['org']}/hotel-reports?month={month}", token=t['other'])
    check('another organization cannot read the report', s in (403, 404), s)
    import urllib.request
    req = urllib.request.Request(f"{co.BASE}/api/partner/organizations/{h1['org']}/hotel-reports/csv?month={month}",
                                 headers={'Authorization': 'Bearer ' + t['partner']})
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            raw, ctype = resp.read(), resp.headers.get('Content-Type', '')
    except Exception as e:  # noqa: BLE001
        raw, ctype = b'', str(e)
    check('CSV is Excel friendly: BOM, ; separator, text/csv', raw.startswith(b'\xef\xbb\xbf') and b';' in raw and 'csv' in ctype,
          (ctype, raw[:60]))


def main():
    t = users()
    org = hh.make_org(co, t['admin'], t['partner'], 'own-chain')
    org2 = hh.make_org(co, t['admin'], t['other'], 'own-other')
    hotel_orgs.extend([org, org2])
    nights = hh.nights_from(40, 16)
    h1 = hh.make_hotel(co, t['admin'], t['partner'], org, nights, label='A')
    h2 = hh.make_hotel(co, t['admin'], t['partner'], org, nights, label='B')
    foreign = hh.make_hotel(co, t['admin'], t['other'], org2, nights, label='F')
    h1['org'] = h2['org'] = org
    s, _, _ = call('POST', '/api/admin/commission-rates', {'vertical': 'HOTEL', 'supplierOrganizationId': org, 'rate': 0.125}, t['admin'])
    check('hotel commission rate created', s in (200, 201), s)
    part_own_sales(t, h1)
    part_race(t, h1)
    part_bulk(t, h1, h2, foreign)
    part_report(t, h1, h2)
    ok, line = money_check.orders(t['admin'], co.order_ids)
    check('money rule over every order of this run', ok, line)


if __name__ == '__main__':
    try:
        main()
    finally:
        co.cleanup()
        if hotel_orgs:
            org_cleanup.psql('payment_db', 'DELETE FROM commission_rates WHERE supplier_organization_id IN ('
                             + ','.join("'" + o + "'" for o in hotel_orgs) + ')')
            org_cleanup.delete_org_rows(hotel_orgs)
    failed = [n for n, ok in co.results if not ok]
    print(f"\nRESULT: {len(co.results) - len(failed)} passed, {len(failed)} failed")
    sys.exit(1 if failed else 0)
