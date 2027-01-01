#!/usr/bin/env python3
"""Live acceptance test for season prices of rental cars (D125, CAR-SEASON-PRICES-CONTRACT).

Own throw-away company (setup and cleanup of scripts/test-car-order.py), nothing else is touched.
 1. Rate without a season: offer lines = one line, total as before.
 2. Season covering days 2 and 3 of a 3-day rental: offer 1 x 1500 + 2 x 2000 = 5500, dailyRate 1833.33.
 3. Overlap 422 SEASON_OVERLAP, past end 422 SEASON_IN_PAST, inverted 422 INVALID_SEASON_RANGE.
 4. Bulk preview stores nothing and names the conflict; bulk apply with a conflict stores nothing.
 5. Order: item amount = offer total; rental priceLines = offer lines.
 6. Season changed after the order: the rental keeps its total and lines.
Credentials never printed.
"""
import datetime
import importlib.util
import pathlib
import secrets
import sys
import time
import uuid

spec = importlib.util.spec_from_file_location('car_order', pathlib.Path(__file__).with_name('test-car-order.py'))
co = importlib.util.module_from_spec(spec)
sys.path.insert(0, str(pathlib.Path(__file__).parent))
spec.loader.exec_module(co)
call, data, err, check = co.call, co.data, co.err, co.check


def main():
    admin_token = co.login(co.env_value('WAYLO_BOOTSTRAP_ADMIN_EMAIL'), co.env_value('WAYLO_BOOTSTRAP_ADMIN_PASSWORD'))
    cust_email = f'car-season-cust-{uuid.uuid4().hex[:10]}@example.test'
    partner_email = f'car-season-partner-{uuid.uuid4().hex[:10]}@example.test'
    pw_c, pw_p = 'Cust1' + secrets.token_urlsafe(16), 'Part1' + secrets.token_urlsafe(16)
    for e, pw in [(cust_email, pw_c), (partner_email, pw_p)]:
        co.register(e, pw)
        co.psql('auth_db', f"UPDATE users SET email_verified = true WHERE email = '{e}'")
        time.sleep(13)
    partner = co.login(partner_email, pw_p)
    cust = co.login(cust_email, pw_c)
    co.cust_token = cust
    co.ensure_driver_licence(cust, admin_token)

    org_id, branch, _vehicle, pick_dt, _ret, pick, _ = co._setup_org(admin_token, partner, partner_email, pickup_days=3)
    ret = (pick_dt + datetime.timedelta(days=3)).strftime('%Y-%m-%dT%H:%M:00')
    P = f'/api/partner/organizations/{org_id}'
    rate = data(call('GET', P + '/rates', token=partner))[0]
    q = f'/api/car-offers?pickupBranchId={branch}&returnBranchId={branch}&pickupAt={pick}&returnAt={ret}&driverAge=30'

    print('\n=== 1: no season = as before ===')
    o = data(call('GET', q, token=cust))[0]
    check('one line', len(o['priceLines']) == 1, o['priceLines'])
    check('total 3 x 1500', float(o['totalAmount']) == 4500.0, o['totalAmount'])

    print('\n=== 2: season on days 2 and 3 ===')
    d2 = (pick_dt + datetime.timedelta(days=1)).date().isoformat()
    d3 = (pick_dt + datetime.timedelta(days=2)).date().isoformat()
    s, b, _ = call('POST', P + f"/rates/{rate['id']}/seasons", {'name': 'Yaz', 'validFrom': d2, 'validTo': d3, 'dailyRate': 2000}, partner)
    check('season created 201', s == 201, s)
    season_id = data((s, b, None))['id'] if s == 201 else None
    o = data(call('GET', q, token=cust))[0]
    lines = [(l['days'], float(l['dailyRate']), l['season']) for l in o['priceLines']]
    check('lines 1 x 1500, 2 x 2000 Yaz', lines == [(1, 1500.0, None), (2, 2000.0, 'Yaz')], lines)
    check('total 5500', float(o['totalAmount']) == 5500.0, o['totalAmount'])
    check('dailyRate average 1833.33', float(o['dailyRate']) == 1833.33, o['dailyRate'])

    print('\n=== 3: rules ===')
    s, b, _ = call('POST', P + f"/rates/{rate['id']}/seasons", {'validFrom': d3, 'validTo': d3, 'dailyRate': 100}, partner)
    check('overlap 422 SEASON_OVERLAP', s == 422 and err(b) == 'SEASON_OVERLAP', (s, err(b)))
    s, b, _ = call('POST', P + f"/rates/{rate['id']}/seasons", {'validFrom': '2020-01-01', 'validTo': '2020-01-02', 'dailyRate': 100}, partner)
    check('past 422 SEASON_IN_PAST', s == 422 and err(b) == 'SEASON_IN_PAST', (s, err(b)))
    s, b, _ = call('POST', P + f"/rates/{rate['id']}/seasons", {'validFrom': d3, 'validTo': d2, 'dailyRate': 100}, partner)
    check('range 422 INVALID_SEASON_RANGE', s == 422 and err(b) == 'INVALID_SEASON_RANGE', (s, err(b)))

    print('\n=== 4: bulk ===')
    bulk = {'allRates': True, 'name': 'Bayram', 'validFrom': d3, 'validTo': d3, 'action': 'PERCENT', 'value': 25, 'rounding': 50, 'preview': True}
    s, b, _ = call('POST', P + '/rates/seasons/bulk', bulk, partner)
    items = (data((s, b, None)) or {}).get('items', [])
    check('preview 200 with the conflict', s == 200 and items and items[0]['conflict'] == 'OVERLAP', (s, items))
    s, b, _ = call('POST', P + '/rates/seasons/bulk', {**bulk, 'preview': False}, partner)
    check('apply with conflict 422', s == 422, s)
    count = data(call('GET', P + '/rates/seasons', token=partner))
    check('nothing stored by the refused bulk', len(count) == 1, len(count))

    print('\n=== 5: order carries the lines ===')
    s, b, _ = call('POST', '/api/orders/car', {'pickupBranchId': branch, 'returnBranchId': branch, 'category': 'ECONOMY',
                                               'transmission': 'MANUAL', 'pickupAt': pick, 'returnAt': ret, 'driverAge': 30}, cust)
    check('order 201', s == 201, s)
    order = data((s, b, None))
    co.order_ids.append(order['id'])
    item = order['items'][0]
    check('item amount 5500', float(item['unitAmount']) == 5500.0, item['unitAmount'])
    rental = data(call('GET', f"/api/rentals/{item['fulfillmentRef']}", token=cust))
    check('rental lines = offer lines', rental['priceLines'] == o['priceLines'], rental['priceLines'])

    print('\n=== 6: season change leaves the rental alone ===')
    call('PUT', P + f"/rates/{rate['id']}/seasons/{season_id}", {'name': 'Yaz', 'validFrom': d2, 'validTo': d3, 'dailyRate': 3000}, partner)
    again = data(call('GET', f"/api/rentals/{item['fulfillmentRef']}", token=cust))
    check('rental total unchanged', float(again['totalAmount']) == 5500.0, again['totalAmount'])


if __name__ == '__main__':
    try:
        main()
    finally:
        co.cleanup()  # category_rates delete cascades to category_rate_seasons
    failed = [r for r in co.results if not r[1]]
    print(f'\n{len(co.results) - len(failed)}/{len(co.results)} checks passed')
    sys.exit(1 if failed else 0)
