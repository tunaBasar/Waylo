#!/usr/bin/env python3
"""Live acceptance of the e-ticaret stopajı (IYZICO-CONTRACT.md 9 and 9.1), through the gateway, default TEST provider.

Own fixtures: two approved hotel organisations (10 % partner commission), one withheld (payout profile WITHHOLD with a
demo TCKN) and one EXEMPT. Pays a hotel order of each, redeems the voucher (release), then checks partner earnings,
the admin "Stopaj raporu" and its CSV. FLIGHT items and the Waylo Arşiv organisation are checked in the database.
Prints PASS/FAIL/SKIP lines and "RESULT x/y". Cleans up what it created. Run by the architect (workers py_compile only).
"""
import importlib.util
import json
import os
import secrets
import pathlib
import sys
import time
import uuid
from datetime import date, timedelta
from decimal import Decimal, ROUND_HALF_UP

ROOT = pathlib.Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location('tp', ROOT / 'scripts' / 'test-payments.py')
tp = importlib.util.module_from_spec(spec)
spec.loader.exec_module(tp)
req, must, psql, register, env_value = tp.req, tp.must, tp.psql, tp.register, tp.env_value
ARCHIVE_ORG = '5a1e7a2c-0000-4000-8000-000000000001'
DEMO_TCKN = '10000000146'
results = []


def check(label, cond, detail=None):
    results.append(bool(cond))
    print(('PASS: ' if cond else 'FAIL: ') + label + ('' if cond or detail is None else f'  -> {str(detail)[:300]}'))


def skip(label, why):
    print(f'SKIP: {label} ({why})')


def d2(v):
    return Decimal(str(v)).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)


def expected_base(order_id):
    """Same split as package-booking WithholdingBase: price / (1 + rates), each tax rounded half up, base = price - taxes."""
    import json
    row = psql('package_booking_db', f"SELECT coalesce(gross_amount, unit_amount * quantity)||'|'||coalesce(discount_amount,0)||'|'"
                                     f"||coalesce(discount_funded_by,'')||'|'||coalesce(tax_lines_json,'[]') "
                                     f"FROM order_items WHERE order_id='{order_id}'")
    gross, discount, funded, lines = row.split('|', 3)
    price = Decimal(gross) - (Decimal(discount) if funded == 'PARTNER' else 0)
    rates = [Decimal(str(t['rate'])) for t in json.loads(lines) if t.get('rate') is not None]
    if not rates:
        return d2(price)
    b = price / (1 + sum(rates))
    return d2(price - sum(d2(b * r) for r in rates))


def fixture(owner, admin, tag):
    org = must('POST', '/api/organizations', {'name': f'wh-{tag}-{uuid.uuid4().hex[:6]}', 'businessType': 'HOTEL',
                                              'legalType': 'COMPANY'}, owner)['id']
    hotel = must('POST', '/api/hotels', {'name': f'Stopaj {tag} hotel', 'city': f'WH{uuid.uuid4().hex[:6]}', 'country': 'TR',
                                         'address': 'Test only', 'starRating': 3, 'organizationId': org}, owner)['id']
    must('POST', f'/api/admin/organizations/{org}/approve', token=admin)
    room = must('POST', f'/api/hotels/{hotel}/room-types', {'code': 'WH_DBL', 'name': 'WH double', 'maxAdults': 2,
                                                           'maxChildren': 0, 'maxOccupancy': 2}, owner)
    plan = must('POST', f'/api/hotels/{hotel}/rate-plans', {'code': 'WH_FLEX', 'name': 'WH flex', 'mealPlan': 'BREAKFAST',
                                                           'cancellationPolicy': 'FREE_CANCELLATION', 'freeCancellationDaysBefore': 2}, owner)
    start = date.today() + timedelta(days=30)
    nights = [(start + timedelta(days=i)).isoformat() for i in range(2)]
    must('PUT', f'/api/hotels/{hotel}/inventory', {'items': [
        {'roomTypeId': room['id'], 'stayDate': n, 'allotment': 4, 'expectedVersion': None} for n in nights],
        'reason': 'withholding acceptance fixture'}, owner)
    must('PUT', f'/api/hotels/{hotel}/rates', {'items': [
        {'roomTypeId': room['id'], 'ratePlanId': plan['id'], 'stayDate': n, 'occupancy': 2, 'currency': 'TRY', 'amount': a}
        for n, a in zip(nights, [1120.00, 1680.00])]}, owner)
    tp.publish_hotel(hotel, owner, admin)
    must('POST', '/api/admin/commission-rates', {'vertical': 'HOTEL', 'supplierOrganizationId': org, 'rate': 0.1000}, admin)
    # payout profile (partner side, WITHHOLD by default) so the report has an unvan and a TCKN
    s, _ = req('PUT', f'/api/partner/organizations/{org}/payout-profile', {
        'legalForm': 'PERSONAL', 'legalTitle': f'Stopaj Test {tag}', 'contactFirstName': 'Stopaj', 'contactLastName': f'Test {tag}',
        'identityNumber': DEMO_TCKN, 'address': 'Atatürk Caddesi No 1 Konak', 'city': 'İzmir',
        'email': f'wh-{tag}@example.com', 'gsmNumber': '+905321112233'}, owner)  # PayoutProfileRules: no .test/.example TLD
    return {'org': org, 'hotel': hotel, 'room': room, 'plan': plan, 'start': start, 'nights': nights, 'profile': s}


def paid_order(f, cust, order_ids):
    q = must('POST', '/api/quotes', {'hotelId': f['hotel'], 'roomTypeId': f['room']['id'], 'ratePlanId': f['plan']['id'],
                                     'checkIn': f['nights'][0], 'checkOut': (f['start'] + timedelta(days=2)).isoformat(),
                                     'rooms': 1, 'adults': 2, 'childrenAges': []}, cust)
    o = must('POST', '/api/orders/hotel', {'quoteId': q['quoteId']}, cust)
    order_ids.append(o['id'])
    i = must('POST', f"/api/payments/orders/{o['id']}/intent", None, cust)
    must('POST', f"/api/payments/intents/{i['id']}/confirm", {'paymentToken': 'TEST_OK'}, cust)
    return o['id']


def redeem(order_id, org, owner, cust):
    v = must('GET', f'/api/orders/{order_id}/vouchers', None, cust)[0]
    psql('package_booking_db', f"UPDATE vouchers SET valid_from = now() - interval '1 hour' WHERE id='{v['voucherId']}'")
    s, _ = req('POST', f'/api/partner/organizations/{org}/vouchers/redeem', {'payload': v['payload']}, owner)
    deadline = time.time() + 30
    while time.time() < deadline:
        if psql('payment_db', f"SELECT status FROM escrow_items WHERE order_id='{order_id}'") == 'RELEASED':
            return s
        time.sleep(2)
    return s


def earnings_row(org, owner, order_id):
    item = psql('payment_db', f"SELECT order_item_id FROM escrow_items WHERE order_id='{order_id}'")
    e = must('GET', f'/api/partner/organizations/{org}/earnings', None, owner)
    return next((r for r in e.get('items') or [] if r['orderItemId'] == item), None), e


def register_with_password(prefix):
    """tp.register plus the password, for WAYLO_KEEP_FIXTURES (the password is written to the file only, never printed)."""
    email = f'{prefix}-{uuid.uuid4().hex[:10]}@example.test'
    pw = 'Pay1' + secrets.token_urlsafe(16)
    must('POST', '/api/auth/register', {'firstName': 'Pay', 'lastName': 'Test', 'email': email, 'password': pw})
    psql('auth_db', f"UPDATE users SET email_verified = true WHERE email = '{email}'")
    time.sleep(13)  # gateway register limit 5/min
    tok = must('POST', '/api/auth/login', {'email': email, 'password': pw})['token']
    return email, pw, tok


def cleanup_all(orgs, hotels, order_ids, emails):
    for org in orgs:
        psql('payment_db', f"DELETE FROM payout_profiles WHERE organization_id='{org}'")
    for i, (hotel, org) in enumerate(zip(hotels, orgs)):
        tp.cleanup(hotel, org, order_ids if i == 0 else [], emails if i == len(orgs) - 1 else [])
    if not orgs:
        tp.cleanup(None, None, order_ids, emails)


def cleanup_file(path):
    data = json.loads(pathlib.Path(path).read_text())
    cleanup_all(data.get('orgs') or [], data.get('hotels') or [], data.get('orders') or [], data.get('emails') or [])
    pathlib.Path(path).unlink()
    print(f'fixtures of {path} cleaned up, file removed')
    return 0


def main():
    keep = os.environ.get('WAYLO_KEEP_FIXTURES')
    emails, order_ids, fixtures = [], [], []
    creds = {}
    started = psql('payment_db', 'SELECT now()')
    try:
        admin = must('POST', '/api/auth/login', {'email': env_value('WAYLO_BOOTSTRAP_ADMIN_EMAIL'),
                                                 'password': env_value('WAYLO_BOOTSTRAP_ADMIN_PASSWORD')})['token']
        if keep:
            e, pw, owner = register_with_password('wh-owner'); emails.append(e)
            creds.update(ownerEmail=e, ownerPassword=pw)
            e, pw, owner_b = register_with_password('wh-exempt-owner'); emails.append(e)
            creds.update(exemptOwnerEmail=e, exemptOwnerPassword=pw)
        else:
            e, owner = register('wh-owner'); emails.append(e)
            owner_b = owner
        e, cust = register('wh-cust'); emails.append(e)

        print('\n=== withheld partner ===')
        a = fixture(owner, admin, 'a'); fixtures.append(a)
        check('payout profile saved (WITHHOLD)', a['profile'] == 200, a['profile'])
        oa = paid_order(a, cust, order_ids)
        base = expected_base(oa)
        expected = d2(base * Decimal('0.01'))
        snap = psql('payment_db', f"SELECT withholding_base||'|'||withholding_rate||'|'||withholding_tax_amount||'|'||supplier_amount"
                                  f"||'|'||commission_amount||'|'||gross_amount FROM escrow_items WHERE order_id='{oa}'").split('|')
        check('escrow snapshot base = sale price without KDV and konaklama vergisi', d2(snap[0]) == base, (snap, base))
        check('rate 1 %', Decimal(snap[1]) == Decimal('0.01'), snap)
        check('stopaj = round(1 % x base, 2, half up)', d2(snap[2]) == expected, (snap, expected))
        check('split: commission + supplier + stopaj = gross', d2(snap[4]) + d2(snap[3]) + d2(snap[2]) == d2(snap[5]), snap)
        row, _ = earnings_row(a['org'], owner, oa)
        check('earnings item has withholdingTaxAmount', row is not None and d2(row['withholdingTaxAmount']) == expected, row)
        check('earnings partnerNet is net of the stopaj', row is not None and d2(row['partnerNet']) == d2(snap[3]), row)

        print('\n=== release and report ===')
        check('voucher redeemed (release)', redeem(oa, a['org'], owner, cust) == 200)
        led = psql('payment_db', f"SELECT coalesce(sum(credit_amount-debit_amount),0) FROM ledger_entries WHERE order_id='{oa}' "
                                 f"AND account='WITHHOLDING_TAX_PAYABLE'")
        check('ledger WITHHOLDING_TAX_PAYABLE credited at release', d2(led) == expected, led)
        bal = psql('payment_db', f"SELECT coalesce(sum(debit_amount)-sum(credit_amount),0) FROM ledger_entries WHERE order_id='{oa}'")
        check('ledger balanced', d2(bal) == 0, bal)
        month = psql('payment_db', "SELECT to_char(now() AT TIME ZONE 'Europe/Istanbul', 'YYYY-MM')")
        rep = must('GET', f'/api/admin/withholding-tax?month={month}', None, admin)
        mine = next((r for r in rep.get('rows') or [] if r['organizationId'] == a['org']), None)
        check('report row for the partner (unvan, TCKN, matrah, stopaj)', mine is not None and mine['legalTitle'] == 'Stopaj Test a'
              and mine['taxIdType'] == 'TCKN' and mine['taxId'] == DEMO_TCKN and d2(mine['base']) == base
              and d2(mine['withheld']) == expected and mine['itemCount'] == 1, mine)
        y, m = map(int, month.split('-'))
        due = date(y + (m == 12), 1 if m == 12 else m + 1, 26).isoformat()
        check('dueDate = 26th of the next month', rep.get('dueDate') == due, rep.get('dueDate'))
        check('report needs ADMIN', req('GET', f'/api/admin/withholding-tax?month={month}', None, owner)[0] in (401, 403))

        import urllib.request
        r = urllib.request.Request(f'{tp.BASE}/api/admin/withholding-tax.csv?month={month}', headers={'Authorization': 'Bearer ' + admin})
        with urllib.request.urlopen(r, timeout=30) as resp:
            raw = resp.read()
            disposition = resp.headers.get('Content-Disposition', '')
        text = raw.decode('utf-8')
        check('CSV starts with a UTF-8 BOM', raw[:3] == b'\xef\xbb\xbf', raw[:3])
        check('CSV header Unvan;VKN/TCKN;Matrah;Stopaj;Kalem sayısı', text.lstrip('\ufeff').startswith('Unvan;VKN/TCKN;Matrah;Stopaj;Kalem sayısı'))
        line = f"Stopaj Test a;{DEMO_TCKN};{str(base).replace('.', ',')};{str(expected).replace('.', ',')};1"
        check('CSV row with decimal comma', line in text, line)
        check('CSV file name stopaj-YYYY-MM.csv', f'stopaj-{month}.csv' in disposition, disposition)

        print('\n=== EXEMPT partner ===')
        b = fixture(owner_b, admin, 'b'); fixtures.append(b)
        check('EXEMPT fixture: payout profile saved', b['profile'] == 200, b['profile'])
        psql('payment_db', f"UPDATE payout_profiles SET withholding_status='EXEMPT', exemption_reason='GVK 9/1-10 test' "
                           f"WHERE organization_id='{b['org']}'")
        # the proof needs a real EXEMPT row: without a profile the UPDATE hits nothing and the partner is withheld
        check('EXEMPT fixture: profile row is EXEMPT', psql('payment_db', f"SELECT withholding_status FROM payout_profiles "
                                                                     f"WHERE organization_id='{b['org']}'") == 'EXEMPT')
        ob = paid_order(b, cust, order_ids)
        wb = psql('payment_db', f"SELECT withholding_tax_amount FROM escrow_items WHERE order_id='{ob}'")
        check('EXEMPT partner: stopaj 0', d2(wb or '0') == 0, wb)

        print('\n=== not withheld by rule ===')
        fl = psql('payment_db', f"SELECT count(*) FROM escrow_items WHERE vertical='FLIGHT' AND held_at >= '{started}' "
                                f"AND withholding_tax_amount > 0")
        check('no FLIGHT item withheld', fl == '0', fl)
        ar = psql('payment_db', f"SELECT count(*) FROM escrow_items WHERE supplier_organization_id='{ARCHIVE_ORG}' "
                                f"AND withholding_tax_amount > 0")
        check('no Waylo Arşiv item withheld', ar == '0', ar)

        skip('same-month refund after release reverses the stopaj',
             'no public API refunds a released HOTEL/CAR/BUS item; covered by WithholdingFlowTest')
    finally:
        orgs, hotels = [f['org'] for f in fixtures], [f['hotel'] for f in fixtures]
        if keep:
            data = dict(creds, orgs=orgs, hotels=hotels, orders=order_ids, emails=emails)
            fd = os.open(keep, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
            with os.fdopen(fd, 'w') as fh:
                json.dump(data, fh, indent=2)
            print(f'fixtures kept in {keep} (clean up: python3 scripts/test-withholding.py --cleanup {keep})')
        else:
            cleanup_all(orgs, hotels, order_ids, emails)
    passed = sum(results)
    print(f'\nRESULT {passed}/{len(results)}')
    return 0 if passed == len(results) else 1


if __name__ == '__main__':
    if len(sys.argv) == 3 and sys.argv[1] == '--cleanup':
        sys.exit(cleanup_file(sys.argv[2]))
    sys.exit(main())
