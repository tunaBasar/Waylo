#!/usr/bin/env python3
"""Live acceptance of DECISIONS-3112-CONTRACT.md 10.2 (commission and payout days on /isletme, read from a public endpoint).
CANLI-KONTROL-51 row 10.2.

  - GET /api/public/commission-rates works without a login and lists only general rates (no company rate, no FLIGHT)
  - every listed rate equals the newest general rate of that business type in the admin list
  - a rate of one company never shows up on the public page
  - payoutBusinessDays is empty when no admin set it; setting 7 shows 7, a value outside 1 to 60 is PAYOUT_DAYS_INVALID,
    the earlier value is put back at the end
No money moves in this script.

  python3 scripts/test-public-rates.py
"""
import importlib.util
import pathlib
import sys
import time
import uuid
from decimal import Decimal

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
_spec = importlib.util.spec_from_file_location('car_base', HERE / 'test-car-order.py')
co = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(co)
call, check, psql, data, err = co.call, co.check, co.psql, co.data, co.err

state = {'admin': None, 'days': 'unset', 'rate_id': None}


def public():
    s, b, _ = call('GET', f'/api/public/commission-rates?n={uuid.uuid4().hex[:6]}')
    return s, data(b) or {}


def main():
    admin = co.login(co.env_value('WAYLO_BOOTSTRAP_ADMIN_EMAIL'), co.env_value('WAYLO_BOOTSTRAP_ADMIN_PASSWORD'))
    state['admin'] = admin
    s, p = public()
    check('public endpoint answers without a login', s == 200, s)
    rates = {r['vertical']: Decimal(str(r['rate'])) for r in p.get('rates') or []}
    check('FLIGHT is never on the public page', 'FLIGHT' not in rates, list(rates))
    admin_rates = data(call('GET', '/api/admin/commission-rates', token=admin)) or []
    general = {}
    for r in sorted((x for x in admin_rates if not x.get('supplierOrganizationId')), key=lambda x: x.get('validFrom') or ''):
        general[r['vertical']] = Decimal(str(r['rate']))
    general.pop('FLIGHT', None)
    check('every public rate is the newest general rate of its business type', rates == general, (rates, general))

    fake_org = str(uuid.uuid4())
    vertical = next(iter(general), 'HOTEL')
    s, b, _ = call('POST', '/api/admin/commission-rates', {'vertical': vertical, 'supplierOrganizationId': fake_org, 'rate': 0.0123}, admin)
    state['rate_id'] = fake_org
    time.sleep(1)
    _s, p2 = public()
    check('a company rate does not change the public page', {r['vertical']: Decimal(str(r['rate'])) for r in p2.get('rates') or []}
          == rates, p2.get('rates'))

    before = (data(call('GET', '/api/admin/payout-settings', token=admin)) or {}).get('payoutBusinessDays')
    state['days'] = before
    check('public payout days equal the admin setting', p.get('payoutBusinessDays') == before, (p.get('payoutBusinessDays'), before))
    s, b, _ = call('PUT', '/api/admin/payout-settings', {'payoutBusinessDays': 0}, admin)
    check('0 days: PAYOUT_DAYS_INVALID', s == 422 and err(b) == 'PAYOUT_DAYS_INVALID', (s, err(b)))
    s, b, _ = call('PUT', '/api/admin/payout-settings', {'payoutBusinessDays': 61}, admin)
    check('61 days: PAYOUT_DAYS_INVALID', s == 422 and err(b) == 'PAYOUT_DAYS_INVALID', (s, err(b)))
    s, b, _ = call('PUT', '/api/admin/payout-settings', {'payoutBusinessDays': 7}, admin)
    check('admin sets 7 business days', s == 200 and (data(b) or {}).get('payoutBusinessDays') == 7, (s, err(b)))
    time.sleep(1)
    check('public page shows 7', public()[1].get('payoutBusinessDays') == 7)
    call('PUT', '/api/admin/payout-settings', {'payoutBusinessDays': None}, admin)
    check('empty setting: public page makes no promise (null)', public()[1].get('payoutBusinessDays') is None)
    s, b, _ = call('PUT', '/api/admin/payout-settings', {'payoutBusinessDays': 7}, co.login(co.env_value('WAYLO_BOOTSTRAP_ADMIN_EMAIL'),
                                                                                           co.env_value('WAYLO_BOOTSTRAP_ADMIN_PASSWORD')) + 'x')
    check('the setting needs an admin token', s in (401, 403), s)


if __name__ == '__main__':
    try:
        main()
    finally:
        if state['admin'] and state['days'] != 'unset':
            call('PUT', '/api/admin/payout-settings', {'payoutBusinessDays': state['days']}, state['admin'])
        if state['rate_id']:
            psql('payment_db', f"DELETE FROM commission_rates WHERE supplier_organization_id='{state['rate_id']}'")
    failed = [n for n, ok in co.results if not ok]
    print(f"\nRESULT: {len(co.results) - len(failed)} passed, {len(failed)} failed")
    sys.exit(1 if failed else 0)
