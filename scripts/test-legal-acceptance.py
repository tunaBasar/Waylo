#!/usr/bin/env python3
"""Live acceptance of DECISIONS-3112-CONTRACT.md 6.4 (stored acceptance of the order documents).
CANLI-KONTROL-51 row 6.4.

  - acceptance is stored with order, user, document version, time and WEB or APP; repeating it returns the same row
  - wrong version or channel: DOCUMENT_VERSION_INVALID / CHANNEL_INVALID; another user cannot accept someone's order
  - split order: each payer accepts for the own share, a stranger to the split is refused
  - with waylo.legal.require-acceptance false (default) a payment without acceptance goes through;
    when the stack runs with it true (LEGAL_REQUIRED=1 in the environment of this script) the payment without
    acceptance is refused with LEGAL_ACCEPTANCE_REQUIRED and goes through after the acceptance
Money rule after every payment.

  python3 scripts/test-legal-acceptance.py            # default stack (flag false)
  LEGAL_REQUIRED=1 python3 scripts/test-legal-acceptance.py
"""
import importlib.util
import os
import pathlib
import secrets
import sys
import time
import uuid

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import hotel_helper as hh  # noqa: E402
import money_check  # noqa: E402
import org_cleanup  # noqa: E402
import split_helper  # noqa: E402

_spec = importlib.util.spec_from_file_location('car_base', HERE / 'test-car-order.py')
co = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(co)
call, check, psql, data, err = co.call, co.check, co.psql, co.data, co.err
REQUIRED = os.environ.get('LEGAL_REQUIRED') == '1'
VERSION = 'taslak-2026-12-31'
hotel_orgs = []


def sub(token):
    import base64
    import json
    p = token.split('.')[1]
    return json.loads(base64.urlsafe_b64decode(p + '=' * (-len(p) % 4)))['sub']


def accept(tok, oid, version=VERSION, channel='WEB', share=None):
    body = {'documentVersion': version, 'channel': channel}
    if share:
        body['shareId'] = share
    return call('POST', f'/api/orders/{oid}/legal-acceptance', body, tok)


def new_order(t, h, night):
    q = hh.quote(co, t['cust'], h, night, hh.next_day(night))
    s, b, _ = call('POST', '/api/orders/package', {'items': [{'vertical': 'HOTEL', 'quoteId': q.get('quoteId')}]}, t['cust'])
    o = data(b) or {}
    if o.get('id'):
        co.order_ids.append(o['id'])
    return o.get('id')


def pay(tok, oid):
    s, b, _ = call('POST', f'/api/payments/orders/{oid}/intent', None, tok)
    if s not in (200, 201):
        return s, err(b)
    s, b, _ = call('POST', f"/api/payments/intents/{(data(b) or {}).get('id')}/confirm", {'paymentToken': 'TEST_OK'}, tok)
    return s, err(b)


def main():
    tag = uuid.uuid4().hex[:8]
    u = {k: (f'legal-{k}-{tag}@example.test', 'Lg1' + secrets.token_urlsafe(16)) for k in ('partner', 'cust', 'friend', 'stranger')}
    for e, pw in u.values():
        co.register(e, pw)
        psql('auth_db', f"UPDATE users SET email_verified = true WHERE email = '{e}'")
        time.sleep(13)
    t = {k: co.login(e, pw) for k, (e, pw) in u.items()}
    t['admin'] = co.login(co.env_value('WAYLO_BOOTSTRAP_ADMIN_EMAIL'), co.env_value('WAYLO_BOOTSTRAP_ADMIN_PASSWORD'))
    org = hh.make_org(co, t['admin'], t['partner'], 'legal')
    hotel_orgs.append(org)
    nights = hh.nights_from(50, 4)
    h = hh.make_hotel(co, t['admin'], t['partner'], org, nights, label='L')
    call('POST', '/api/admin/commission-rates', {'vertical': 'HOTEL', 'supplierOrganizationId': org, 'rate': 0.125}, t['admin'])

    print('\n=== 6.4 stored acceptance ===')
    oid = new_order(t, h, nights[0])
    check('hotel order created', bool(oid))
    s, b, _ = accept(t['cust'], oid, version='')
    check('empty document version: DOCUMENT_VERSION_INVALID', s == 422 and err(b) == 'DOCUMENT_VERSION_INVALID', (s, err(b)))
    s, b, _ = accept(t['cust'], oid, channel='FAX')
    check('unknown channel: CHANNEL_INVALID', s == 422 and err(b) == 'CHANNEL_INVALID', (s, err(b)))
    s, b, _ = accept(t['stranger'], oid)
    check('another user cannot accept this order', s in (403, 404), s)
    if REQUIRED:
        s, e = pay(t['cust'], oid)
        check('flag on: payment without acceptance is refused (LEGAL_ACCEPTANCE_REQUIRED)', s == 422 and e == 'LEGAL_ACCEPTANCE_REQUIRED', (s, e))
    s, b, _ = accept(t['cust'], oid, channel='app')
    a = data(b) or {}
    check('acceptance stored with version, channel APP and time', s == 200 and str(a.get('documentVersion', '')).split('|')[0] == VERSION
          and a.get('channel') == 'APP' and a.get('userId') == sub(t['cust']), (s, a))
    s, b2, _ = accept(t['cust'], oid, channel='APP')
    check('repeating returns the same row', (data(b2) or {}).get('id') == a.get('id'), (data(b2) or {}).get('id'))
    row = psql('package_booking_db', f"SELECT document_version||'|'||channel FROM order_legal_acceptances WHERE order_id='{oid}'")
    # since 1ea84f42 the stored version names the documents too: taslak-...|OBF+MSS
    check('exactly one row in order_legal_acceptances', '\n' not in row and row.startswith(VERSION) and row.endswith('|APP'), row)
    mine = data(call('GET', f'/api/orders/{oid}/legal-acceptance', token=t['cust'])) or []
    check('the customer reads the own acceptance', len(mine) == 1, len(mine))
    s, e = pay(t['cust'], oid)
    check('payment after the acceptance goes through', s == 200, (s, e))
    ok, line = money_check.order(t['admin'], oid)
    check('money rule after the accepted payment', ok, line)

    print('\n=== payment without acceptance (flag {}) ==='.format('on' if REQUIRED else 'off'))
    oid2 = new_order(t, h, nights[1])
    s, e = pay(t['cust'], oid2)
    if REQUIRED:
        check('flag on: refused without acceptance', s == 422 and e == 'LEGAL_ACCEPTANCE_REQUIRED', (s, e))
    else:
        check('flag off (default while the texts are drafts): payment without acceptance goes through', s == 200, (s, e))
    ok, line = money_check.order(t['admin'], oid2)
    check('money rule after the second order', ok, line)

    print('\n=== split order: each payer for the own share ===')
    check('customer and friend are friends', split_helper.make_friends(t['cust'], t['friend'], u['friend'][0]))
    oid3 = new_order(t, h, nights[2])
    s, split, _ = split_helper._call('POST', f'/api/orders/{oid3}/split', {'participantIds': [sub(t['friend'])]}, t['cust'])
    shares = (split or {}).get('shares') or []
    mine_s = (split or {}).get('myShareId')
    theirs = next((x['shareId'] for x in shares if x.get('participantId') == sub(t['friend'])), None)
    split_helper._call('POST', f'/api/orders/{oid3}/split/shares/{theirs}/accept', None, t['friend'])
    s, b, _ = accept(t['stranger'], oid3, share=theirs)
    check('a stranger cannot accept a share of the split', s in (403, 404), s)
    s1, _, _ = accept(t['cust'], oid3, share=mine_s)
    s2, _, _ = accept(t['friend'], oid3, share=theirs)
    check('owner and friend accept their shares', s1 == 200 and s2 == 200, (s1, s2))
    n = psql('package_booking_db', f"SELECT count(DISTINCT share_id) FROM order_legal_acceptances WHERE order_id='{oid3}'")
    check('two share acceptances stored', n == '2', n)
    ok = split_helper.pay_share(t['cust'], oid3, mine_s) and split_helper.pay_share(t['friend'], oid3, theirs)
    check('both shares paid', ok)
    ok, line = money_check.order(t['admin'], oid3)
    check('money rule after the split payments', ok, line)
    ok, line = money_check.orders(t['admin'], co.order_ids)
    check('money rule over every order of this run', ok, line)


if __name__ == '__main__':
    try:
        main()
    finally:
        if co.order_ids:
            ids = ','.join("'" + o + "'" for o in co.order_ids)
            psql('package_booking_db', f'DELETE FROM order_legal_acceptances WHERE order_id IN ({ids})')
        if co.created_emails:
            q = ','.join("'" + e + "'" for e in co.created_emails)
            psql('crm_db', f'DELETE FROM friendships WHERE requester_id IN (SELECT id FROM customers WHERE email IN ({q})) '
                           f'OR addressee_id IN (SELECT id FROM customers WHERE email IN ({q}))')
        co.cleanup()
        if hotel_orgs:
            psql('payment_db', 'DELETE FROM commission_rates WHERE supplier_organization_id IN ('
                 + ','.join("'" + o + "'" for o in hotel_orgs) + ')')
            org_cleanup.delete_org_rows(hotel_orgs)
    failed = [n for n, ok in co.results if not ok]
    print(f"\nRESULT: {len(co.results) - len(failed)} passed, {len(failed)} failed")
    sys.exit(1 if failed else 0)
