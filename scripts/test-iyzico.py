#!/usr/bin/env python3
"""Live iyzico sandbox run (IYZICO-CONTRACT.md 7). Run by the architect only after iyzico activated the marketplace on the
sandbox account (BLOCKERS B9), with the override:
  docker compose -f docker-compose.yml -f scripts/docker-compose.iyzico.yml up -d --no-deps --no-build payment-service

Steps (stops at the first failure, prints PASS/FAIL per step, never a key, IBAN, TCKN/VKN or card number):
  1. checkout-mode is HOSTED_PAGE with provider IYZICO
  2. scripts/seed-payout-profiles.py (sub-merchant keys for every seeded organisation and the flight seller)
  3. the given PENDING order (--order, a hotel + flight order of --customer-email) gets an intent and a hosted checkout
  4. Playwright pays on iyzico's sandbox page with the test card 5526080000000006 (any future expiry, any CVC, 3DS code
     283126 on the sandbox bank page), the browser lands on the result page; the order payment becomes AUTHORIZED
  5. --refund-item: the order is cancelled through the whole-order cancel (refund on each item's own ref)
  6. --item-cancel ITEM (D105): only that item is cancelled (GET cancel-quote, POST cancel); the item is refunded on its
     own ref, the payment becomes PARTIALLY_REFUNDED and the order stays CONFIRMED
  7. --redeem-item ITEM --partner-email E: the partner (a member of the item's organisation, password in
     TEST_IYZICO_PARTNER_PASSWORD or SEED_HOTEL_PARTNER_PASSWORD) scans the item's voucher; the voucher window is moved
     to now in the local database first (as scripts/test-bus.py does); the escrow item is released, which approves the
     item at iyzico (item/approve)

Credentials from the environment or .env: SEED_ADMIN_EMAIL/PASSWORD, the customer's password in TEST_IYZICO_CUSTOMER_PASSWORD.
"""
import argparse
import json
import os
import pathlib
import subprocess
import sys
import time
import urllib.error
import urllib.request

BASE = os.environ.get('SEED_BASE', 'http://localhost:8080')
WEB = os.environ.get('WEB_BASE', 'http://localhost:3000')
ROOT = pathlib.Path(__file__).resolve().parent.parent
TEST_CARD = '5526080000000006'


def env(key):
    if os.environ.get(key):
        return os.environ[key]
    f = ROOT / '.env'
    if f.exists():
        for line in f.read_text().splitlines():
            if line.startswith(key + '='):
                return line.split('=', 1)[1].strip().strip('"').strip("'")
    return ''


def call(method, path, body=None, token=None):
    h = {'Content-Type': 'application/json'}
    if token:
        h['Authorization'] = 'Bearer ' + token
    data = json.dumps(body).encode() if body is not None else None
    try:
        with urllib.request.urlopen(urllib.request.Request(BASE + path, data=data, method=method, headers=h), timeout=60) as r:
            b = r.read()
            return r.status, json.loads(b) if b else {}
    except urllib.error.HTTPError as e:
        raw = e.read()
        try:
            body_json = json.loads(raw)
        except ValueError:
            body_json = {}
        if isinstance(body_json, dict):
            print(f"  [HTTP {e.code}] {method} {path} error={body_json.get('error')} message={body_json.get('message')}")
        else:
            print(f"  [HTTP {e.code}] {method} {path} body={raw[:300]!r}")
        return e.code, body_json


def step(name, ok, detail=''):
    print(f"  [{'PASS' if ok else 'FAIL'}] {name}{(': ' + detail) if detail else ''}")
    if not ok:
        sys.exit(1)


def login(email, password):
    s, b = call('POST', '/api/auth/login', {'email': email, 'password': password})
    step(f'login {email.split("@")[0]}', s == 200, str(s))
    return b['data']['token']


def pay_on_iyzico_page(url):
    """Fills iyzico's sandbox checkout form. Needs `pip install playwright` and `playwright install chromium`."""
    import re
    from urllib.parse import urlparse
    from playwright.sync_api import sync_playwright
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page()
        try:
            checkout_host = urlparse(url).netloc
            page.goto(url, wait_until='networkidle')
            page.locator('#ccname').fill('Waylo Test')
            page.locator('#ccnumber').press_sequentially(TEST_CARD, delay=30)
            page.locator('#ccexp').press_sequentially('1230', delay=30)
            page.locator('#cccvc').fill('123')
            page.get_by_role('button', name=re.compile(r'ÖDE\s*$')).click()
            page.wait_for_url(lambda u: u.startswith(WEB) or urlparse(u).netloc != checkout_host, timeout=60000)
            if not page.url.startswith(WEB):
                page.wait_for_load_state('domcontentloaded')
                inputs = [
                    f"{i.get_attribute('id')}/{i.get_attribute('name')}/{i.get_attribute('type')}/{i.get_attribute('placeholder')}"
                    for i in page.locator('input:visible').all()]
                buttons = [t.strip() for t in page.locator('button:visible, input[type=submit]:visible, input[type=button]:visible').all_inner_texts()]
                print(f'3DS page host={urlparse(page.url).netloc} inputs={inputs} buttons={buttons}')
                page.locator('input[type=text]:visible, input[type=password]:visible, input[type=tel]:visible').first.fill('283126')
                page.locator('button:visible, input[type=submit]:visible').first.click()
                page.wait_for_url(lambda u: u.startswith(WEB), timeout=60000)
            landed = page.url
        except Exception:
            page.screenshot(path='/tmp/iyzico-fail.png')
            raise
        finally:
            browser.close()
        return landed


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--order', required=True, help='PENDING hotel + flight order of the customer')
    ap.add_argument('--customer-email', required=True)
    ap.add_argument('--refund-item', help='cancel the whole order after payment (refund on every item ref)')
    ap.add_argument('--item-cancel', help='orderItemId to cancel on its own after payment (D105, partial refund)')
    ap.add_argument('--redeem-item', help='orderItemId whose voucher the partner scans after payment (iyzico approve)')
    ap.add_argument('--partner-email', help='partner of the item organisation for --redeem-item')
    ap.add_argument('--skip-seed', action='store_true')
    args = ap.parse_args()

    customer = login(args.customer_email, env('TEST_IYZICO_CUSTOMER_PASSWORD'))
    s, b = call('GET', '/api/payments/checkout-mode', token=customer)
    mode = (b.get('data') or {})
    step('checkout-mode HOSTED_PAGE / IYZICO', s == 200 and mode.get('checkoutMode') == 'HOSTED_PAGE'
         and mode.get('provider') == 'IYZICO', json.dumps(mode))

    if not args.skip_seed:
        r = subprocess.run([sys.executable, str(ROOT / 'scripts/seed-payout-profiles.py')])
        step('seed-payout-profiles (sub-merchants)', r.returncode == 0)

    s, b = call('POST', f'/api/payments/orders/{args.order}/intent', token=customer)
    step('intent', s in (200, 201), str(s))
    intent = b['data']
    step('intent is HOSTED_PAGE', intent.get('checkoutMode') == 'HOSTED_PAGE')
    s, b = call('POST', f'/api/payments/intents/{intent["id"]}/checkout', {'client': 'WEB'}, customer)
    if s == 422 and b.get('error') == 'BILLING_INFO_REQUIRED':
        call('PUT', '/api/customers/me/billing', {'phone': '05321234567', 'address': 'Demo Mah. Örnek Cad. No 1', 'city': 'İstanbul'},
             customer)
        s, b = call('POST', f'/api/payments/intents/{intent["id"]}/checkout', {'client': 'WEB'}, customer)
    step('checkout session', s == 200, str(s) + ' ' + str(b.get('error', '')))
    landed = pay_on_iyzico_page(b['data']['paymentPageUrl'])
    step('browser back on the result page', landed.startswith(WEB + '/odeme/sonuc'), landed.split('?')[0])

    status = None
    for _ in range(30):
        s, b = call('GET', f'/api/payments/orders/{args.order}', token=customer)
        status = ((b.get('data') or {}).get('intent') or {}).get('status')
        if status in ('AUTHORIZED', 'FAILED'):
            break
        time.sleep(5)
    step('payment AUTHORIZED', status == 'AUTHORIZED', str(status))
    items = (b.get('data') or {}).get('items') or []
    step('escrow items held', len(items) >= 1, str(len(items)))
    s, ob = call('GET', f'/api/orders/{args.order}', token=customer)
    step('order CONFIRMED after payment', s == 200 and (ob.get('data') or {}).get('status') == 'CONFIRMED',
         str((ob.get('data') or {}).get('status')))

    if args.refund_item:
        # /items/{id}/cancel is the two-step DUFFEL flight cancel (needs a quoteId from GET cancel-quote);
        # a HOTEL item is cancelled through the whole-order cancel.
        s, b = call('POST', f'/api/orders/{args.order}/cancel', None, customer)
        step('order cancel and refund', s == 200 and (b.get('data') or {}).get('status') == 'CANCELLED',
             f"{s} {b.get('error', '')} {b.get('message', '')}")
        # FREE_CANCELLATION (or FREE_UNTIL before the deadline) refunds every item on its own item ref; a NON_REFUNDABLE
        # or late cancel releases the item to the partner instead (iyzico approve, no refund).
        s, pb = call('GET', f'/api/payments/orders/{args.order}', token=customer)
        pd = pb.get('data') or {}
        pstatus = (pd.get('intent') or {}).get('status')
        istat = sorted({i.get('status') for i in (pd.get('items') or [])})
        step('payment REFUNDED after cancel (needs a refundable policy)', pstatus in ('REFUNDED', 'PARTIALLY_REFUNDED'),
             f'{pstatus} items={istat}')

    if args.item_cancel:
        s, b = call('GET', f'/api/orders/{args.order}/items/{args.item_cancel}/cancel-quote', token=customer)
        q = b.get('data') or {}
        step('item cancel-quote (no quote id, refund > 0)', s == 200 and q.get('quoteId') is None and float(q.get('refundTry') or 0) > 0,
             f"{s} refundTry={q.get('refundTry')}")
        s, b = call('POST', f'/api/orders/{args.order}/items/{args.item_cancel}/cancel', None, customer)
        step('item cancel', s == 200, f"{s} {b.get('error', '')}")
        s, ob = call('GET', f'/api/orders/{args.order}', token=customer)
        step('order stays CONFIRMED', (ob.get('data') or {}).get('status') == 'CONFIRMED', str((ob.get('data') or {}).get('status')))
        s, pb = call('GET', f'/api/payments/orders/{args.order}', token=customer)
        pd = pb.get('data') or {}
        pstatus = (pd.get('intent') or {}).get('status')
        by_item = {i.get('orderItemId'): i.get('status') for i in (pd.get('items') or [])}
        step('payment PARTIALLY_REFUNDED, only that item REFUNDED', pstatus == 'PARTIALLY_REFUNDED'
             and by_item.get(args.item_cancel) == 'REFUNDED' and list(by_item.values()).count('REFUNDED') == 1,
             f'{pstatus} items={sorted(by_item.values())}')

    if args.redeem_item:
        partner = login(args.partner_email, env('TEST_IYZICO_PARTNER_PASSWORD') or env('SEED_HOTEL_PARTNER_PASSWORD'))
        s, b = call('GET', f'/api/orders/{args.order}/vouchers', token=customer)
        vouchers = [v for v in (b.get('data') or []) if v.get('orderItemId') in (None, args.redeem_item)]
        step('voucher for the item', s == 200 and len(vouchers) >= 1, f'{s} {len(vouchers)}')
        vid = vouchers[0]['voucherId']
        payload = vouchers[0].get('payload') or ''
        # test only: open the voucher window now in the local database (a stay weeks ahead is not scannable yet)
        def local_sql(sql):
            return subprocess.run(['docker', 'exec', 'waylo-postgres', 'sh', '-c',
                                   'psql -U "${POSTGRES_USER:-waylo}" -d package_booking_db -At -c "$0"', sql],
                                  capture_output=True, text=True)
        r = local_sql(f"UPDATE vouchers SET valid_from = now() - interval '1 hour', valid_until = now() + interval '1 hour' "
                      f"WHERE id='{vid}'")
        step('voucher window opened (local test database)', r.returncode == 0, r.stderr.strip()[:120])
        org = local_sql(f"SELECT supplier_organization_id FROM order_items WHERE id='{args.redeem_item}'").stdout.strip()
        step('item organisation known', len(org) == 36, org)
        s, b = call('POST', f'/api/partner/organizations/{org}/vouchers/redeem', {'payload': payload}, partner)
        step('partner redeem releases the escrow', s == 200, f"{s} {b.get('error', '')}")
        s, pb = call('GET', f'/api/payments/orders/{args.order}', token=customer)
        pd = pb.get('data') or {}
        pstatus = (pd.get('intent') or {}).get('status')
        by_item = {i.get('orderItemId'): i.get('status') for i in (pd.get('items') or [])}
        step('item RELEASED (iyzico item/approve), payment RELEASED or PARTIALLY_RELEASED',
             by_item.get(args.redeem_item) == 'RELEASED' and pstatus in ('RELEASED', 'PARTIALLY_RELEASED'),
             f'{pstatus} items={sorted(by_item.values())}')
    print('Bitti: canlı iyzico akışı tamamlandı.')


if __name__ == '__main__':
    main()
