#!/usr/bin/env python3
"""Live acceptance of DECISIONS-3112-CONTRACT.md 4.4 (channel connection, /api/channel/v1, API keys).
CANLI-KONTROL-51 row 4.4.

  - a key is shown once, stored hashed (only the prefix in the list), with name, permissions and last use
  - hotels, availability and prices: read and write by date range; writes show up in the inventory and rate rows
  - reservations since a time with a cursor: the Waylo order of this run is listed
  - a hotel of another organization: 404 NOT_FOUND; a key without the permission: 403 PERMISSION_DENIED
  - no key: 401 API_KEY_MISSING, even with spoofed X-User-Id / X-User-Role headers; a user token is not a key
  - a revoked key: 401 API_KEY_REVOKED
  - rate limit in the gateway (waylo.gateway.channel-per-minute, default 120): 429 RATE_LIMITED, error body in English
Money rule for the Waylo order.

  python3 scripts/test-channel-api.py
"""
import importlib.util
import os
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
PER_MINUTE = int(os.environ.get('CHANNEL_PER_MINUTE', '120'))
V1 = '/api/channel/v1'
hotel_orgs = []


def ch(method, path, key, body=None, extra=None):
    h = {'X-Api-Key': key} if key else {}
    h.update(extra or {})
    return call(method, V1 + path, body, headers=h)


def code(b):
    return ((b or {}).get('error') or {}).get('code') if isinstance((b or {}).get('error'), dict) else err(b)


def new_key(tok, org, perms, name='acceptance'):
    s, b, _ = call('POST', f'/api/partner/organizations/{org}/channel-keys', {'name': name, 'permissions': perms}, tok)
    return s, data(b) or {}


def main():
    tag = uuid.uuid4().hex[:8]
    u = {k: (f'chan-{k}-{tag}@example.test', 'Ch1' + secrets.token_urlsafe(16)) for k in ('partner', 'other', 'cust')}
    for e, pw in u.values():
        co.register(e, pw)
        psql('auth_db', f"UPDATE users SET email_verified = true WHERE email = '{e}'")
        time.sleep(13)
    t = {k: co.login(e, pw) for k, (e, pw) in u.items()}
    t['admin'] = co.login(co.env_value('WAYLO_BOOTSTRAP_ADMIN_EMAIL'), co.env_value('WAYLO_BOOTSTRAP_ADMIN_PASSWORD'))
    org = hh.make_org(co, t['admin'], t['partner'], 'chan')
    org2 = hh.make_org(co, t['admin'], t['other'], 'chan-other')
    hotel_orgs.extend([org, org2])
    nights = hh.nights_from(60, 3)
    h = hh.make_hotel(co, t['admin'], t['partner'], org, nights, label='C')
    foreign = hh.make_hotel(co, t['admin'], t['other'], org2, nights, label='X')
    call('POST', '/api/admin/commission-rates', {'vertical': 'HOTEL', 'supplierOrganizationId': org, 'rate': 0.125}, t['admin'])

    print('\n=== keys ===')
    all_perms = ['AVAILABILITY_READ', 'AVAILABILITY_WRITE', 'RATES_READ', 'RATES_WRITE', 'RESERVATIONS_READ']
    s, created = new_key(t['partner'], org, all_perms)
    secret = created.get('secret') or ''
    kid = (created.get('key') or {}).get('id')
    check('key created, secret shown once (wlc_ prefix)', s in (200, 201) and secret.startswith('wlc_'), (s, secret[:8]))
    lst = data(call('GET', f'/api/partner/organizations/{org}/channel-keys', token=t['partner'])) or []
    check('the list shows only the prefix, never the secret', lst and all('secret' not in x for x in lst)
          and secret not in str(lst) and any(secret.startswith(x.get('prefix') or '?') for x in lst), lst)
    stored = psql('hotel_db', f"SELECT count(*) FROM channel_api_keys WHERE organization_id='{org}' AND position('{secret}' in "
                              f"coalesce(key_hash,'')) > 0")
    check('the secret is not stored in clear', stored == '0', stored)
    s, b, _ = call('POST', f'/api/partner/organizations/{org}/channel-keys', {'name': 'x', 'permissions': ['RATES_READ']}, t['other'])
    check('another organization cannot create a key here', s in (403, 404), s)
    _s, ro = new_key(t['partner'], org, ['RATES_READ'], 'read only')
    ro_secret = ro.get('secret')

    print('\n=== read and write ===')
    s, b, _ = ch('GET', '/hotels', secret)
    hs = data(b) or []
    check('hotels: only the own hotel with room types and rate plans', s == 200 and [x['id'] for x in hs] == [h['id']]
          and len(hs[0].get('roomTypes') or []) == 2, (s, [x.get('id') for x in hs]))
    s, b, _ = ch('GET', f"/hotels/{h['id']}/availability?from={nights[0]}&to={nights[2]}", secret)
    av = data(b) or []
    check('availability read by date range', s == 200 and len(av) >= 4, (s, len(av)))
    s, b, _ = ch('PUT', f"/hotels/{h['id']}/availability", secret,
                 {'items': [{'roomTypeId': h['room']['id'], 'date': nights[1], 'allotment': 9}]})
    check('availability write is 200', s == 200, (s, code(b)))
    check('the write is in the inventory row', psql('hotel_db', f"SELECT allotment FROM daily_inventory WHERE hotel_id='{h['id']}' "
          f"AND room_type_id='{h['room']['id']}' AND stay_date='{nights[1]}'") == '9')
    s, b, _ = ch('PUT', f"/hotels/{h['id']}/rates", secret, {'items': [{'roomTypeId': h['room']['id'], 'ratePlanId': h['plan']['id'],
                                                                          'date': nights[1], 'occupancy': 2, 'amount': 1234.50,
                                                                          'currency': 'TRY'}]})
    check('rate write is 200', s == 200, (s, code(b)))
    s, b, _ = ch('GET', f"/hotels/{h['id']}/rates?from={nights[1]}&to={nights[1]}", secret)
    r = [x for x in (data(b) or []) if x.get('roomTypeId') == h['room']['id']]
    check('rate read returns the written price', r and Decimal(str(r[0]['amount'])) == Decimal('1234.50'), r)
    s, b, _ = ch('GET', f"/hotels/{h['id']}/availability?from={nights[2]}&to={nights[0]}", secret)
    check('from after to: 400 BAD_REQUEST in English', s == 400 and code(b) == 'BAD_REQUEST', (s, code(b)))

    print('\n=== reservations ===')
    since = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(time.time() - 60))
    s, o, paid = hh.order_and_pay(co, t['cust'], h, nights[0], nights[1])
    check('Waylo order paid', paid, s)
    time.sleep(3)
    found, cursor, pages = [], None, 0
    while pages < 10:
        q = f'/reservations?since={since}' + (f'&cursor={cursor}' if cursor else '')
        s, b, _ = ch('GET', q, secret)
        found += [x for x in ((b or {}).get('data') or [])]
        cursor = (b or {}).get('nextCursor')
        pages += 1
        if not cursor:
            break
    check('reservations since a time list the confirmed Waylo stay', any(x.get('hotelId') == h['id'] and x.get('status') == 'CONFIRMED'
                                                                     for x in found), found[:2])
    if o.get('id'):
        ok, line = money_check.order(t['admin'], o['id'])
        check('money rule after the Waylo order', ok, line)

    print('\n=== refusals ===')
    s, b, _ = ch('GET', f"/hotels/{foreign['id']}/availability?from={nights[0]}&to={nights[1]}", secret)
    check('a hotel of another organization: 404 NOT_FOUND', s == 404 and code(b) == 'NOT_FOUND', (s, code(b)))
    s, b, _ = ch('PUT', f"/hotels/{foreign['id']}/availability", secret,
                 {'items': [{'roomTypeId': foreign['room']['id'], 'date': nights[1], 'allotment': 0}]})
    check('no write into a foreign hotel', s == 404 and psql('hotel_db', f"SELECT allotment FROM daily_inventory WHERE "
          f"hotel_id='{foreign['id']}' AND room_type_id='{foreign['room']['id']}' AND stay_date='{nights[1]}'") == '5', s)
    s, b, _ = ch('PUT', f"/hotels/{h['id']}/availability", ro_secret,
                 {'items': [{'roomTypeId': h['room']['id'], 'date': nights[1], 'allotment': 1}]})
    check('a read-only key cannot write: 403 PERMISSION_DENIED', s == 403 and code(b) == 'PERMISSION_DENIED', (s, code(b)))
    spoof = {'X-User-Id': str(uuid.uuid4()), 'X-User-Role': 'ADMIN', 'X-Organization-Id': org}
    s, b, _ = ch('GET', '/hotels', None, extra=spoof)
    check('no key with spoofed identity headers: 401 API_KEY_MISSING', s == 401 and code(b) == 'API_KEY_MISSING', (s, code(b)))
    s, b, _ = ch('GET', '/hotels', None, extra={'Authorization': 'Bearer ' + t['partner']})
    check('a user token is not a key: 401', s == 401, (s, code(b)))
    s, b, _ = ch('GET', '/hotels', secret[:-2] + 'zz')
    check('a wrong secret: 401 API_KEY_INVALID', s == 401 and code(b) == 'API_KEY_INVALID', (s, code(b)))
    k = next((x for x in data(call('GET', f'/api/partner/organizations/{org}/channel-keys', token=t['partner'])) or []
              if x.get('id') == kid), {})
    check('last use is recorded', bool(k.get('lastUsedAt')), k.get('lastUsedAt'))

    print(f'\n=== rate limit ({PER_MINUTE} per minute per key) ===')
    _s, rl = new_key(t['partner'], org, ['RATES_READ'], 'rate limit')
    statuses, last = [], None
    for _ in range(PER_MINUTE + 5):
        s, b, _ = ch('GET', '/hotels', rl.get('secret'))
        statuses.append(s)
        if s == 429:
            last = b
            break
    check('the gateway answers 429 RATE_LIMITED after the limit', statuses[-1] == 429 and code(last) == 'RATE_LIMITED',
          (len(statuses), statuses[-3:], last))
    s, b, _ = ch('GET', '/hotels', secret)
    check('another key is not limited by it', s == 200, s)

    s, b, _ = call('POST', f'/api/partner/organizations/{org}/channel-keys/{kid}/revoke', None, t['partner'])
    check('revoke is 200', s == 200, (s, err(b)))
    s, b, _ = ch('GET', '/hotels', secret)
    check('a revoked key: 401 API_KEY_REVOKED', s == 401 and code(b) == 'API_KEY_REVOKED', (s, code(b)))
    ok, line = money_check.orders(t['admin'], co.order_ids)
    check('money rule over every order of this run', ok, line)


if __name__ == '__main__':
    try:
        main()
    finally:
        co.cleanup()
        if hotel_orgs:
            psql('payment_db', 'DELETE FROM commission_rates WHERE supplier_organization_id IN ('
                 + ','.join("'" + o + "'" for o in hotel_orgs) + ')')
            org_cleanup.delete_org_rows(hotel_orgs)
    failed = [n for n, ok in co.results if not ok]
    print(f"\nRESULT: {len(co.results) - len(failed)} passed, {len(failed)} failed")
    sys.exit(1 if failed else 0)
