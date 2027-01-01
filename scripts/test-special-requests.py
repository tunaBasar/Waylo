#!/usr/bin/env python3
"""Live acceptance test for D129 special requests (docs/contracts/SPECIAL-REQUESTS-CONTRACT.md).

Uses the fixture helpers of scripts/test-car-order.py (throw-away CAR_RENTAL org, partner, customers, licence) and checks:
 1. Customer car order (PENDING), PUT a special request: 200 OPEN, text as sent, price unchanged.
 2. Abuse: HTML, a link, 501 characters -> 422 SPECIAL_REQUEST_INVALID; a stranger -> 404; GET by the owner.
 3. Pay: the order is CONFIRMED, total unchanged; PUT after payment -> 422 SPECIAL_REQUEST_CLOSED.
 4. Partner list (OPEN) shows the request with the rental id as fulfillmentRef; a stranger gets 403.
 5. Partner answers ACCEPTED with a note; a second answer -> 422 SPECIAL_REQUEST_NOT_OPEN; the customer sees ACCEPTED.
 6. The customer gets the answer as an EMAIL and a PUSH row (notification-service), the request text is not in them.
 7. The request text never appears in the package-booking log of this run.
Credentials never printed. Unique users per run. Clean-up deletes only this run's data (the special request rows go with
their order items, ON DELETE CASCADE).
"""
import importlib.util
import pathlib
import secrets
import subprocess
import sys
import time
import uuid

HERE = pathlib.Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('car_order', HERE / 'test-car-order.py')
co = importlib.util.module_from_spec(spec)
sys.path.insert(0, str(HERE))
spec.loader.exec_module(co)
# a worktree has no .env: SEED_ROOT points at the checkout that has it
co.ROOT = pathlib.Path(__import__('os').environ.get('SEED_ROOT') or co.ROOT)
call, data, err, check, psql, login, register = co.call, co.data, co.err, co.check, co.psql, co.login, co.register

TEXT = 'Bebek koltuğu rica ediyoruz. Test ' + uuid.uuid4().hex[:6]
CUST_IDS = []


def main():
    started = time.strftime('%Y-%m-%dT%H:%M:%S')
    admin_token = login(co.env_value('WAYLO_BOOTSTRAP_ADMIN_EMAIL'), co.env_value('WAYLO_BOOTSTRAP_ADMIN_PASSWORD'))
    emails = {k: f'sr-{k}-{uuid.uuid4().hex[:10]}@walkthrough.dev' for k in ('cust', 'partner', 'other')}
    pws = {k: k.title() + '1' + secrets.token_urlsafe(16) for k in emails}
    for k in emails:
        register(emails[k], pws[k])
        psql('auth_db', f"UPDATE users SET email_verified = true WHERE email = '{emails[k]}'")
        time.sleep(13)  # gateway rate limit between registrations
    tok = {k: login(emails[k], pws[k]) for k in emails}
    co.cust_token = tok['cust']
    co.ensure_driver_licence(tok['cust'], admin_token)
    org_id, branch, _vehicle, _p, _r, pickup_at, return_at = co._setup_org(admin_token, tok['partner'], emails['partner'])

    print('\n=== 1: order and special request ===')
    s, b, _ = call('POST', '/api/orders/car', {'pickupBranchId': branch, 'returnBranchId': branch, 'category': 'ECONOMY',
                                               'transmission': 'MANUAL', 'pickupAt': pickup_at, 'returnAt': return_at,
                                               'driverAge': 30}, tok['cust'])
    check('car order 201', s == 201, s)
    order = data(b)
    co.order_ids.append(order['id'])
    item = order['items'][0]
    path = f"/api/orders/{order['id']}/items/{item['id']}/special-request"
    s, b, _ = call('PUT', path, {'text': TEXT}, tok['cust'])
    check('PUT special request 200 OPEN', s == 200 and data(b)['status'] == 'OPEN' and data(b)['text'] == TEXT, (s, b))
    s, b, _ = call('GET', f"/api/orders/{order['id']}", token=tok['cust'])
    check('total unchanged by the request', float(data(b)['totalAmount']) == float(order['totalAmount']))

    print('\n=== 2: abuse and access ===')
    for name, bad in (('HTML', '<b>x</b>'), ('link', 'bakınız ornek.com'), ('length', 'a' * 501)):
        s, b, _ = call('PUT', path, {'text': bad}, tok['cust'])
        check(f'{name} -> 422 SPECIAL_REQUEST_INVALID', s == 422 and err(b) == 'SPECIAL_REQUEST_INVALID', (s, err(b)))
    s, b, _ = call('PUT', path, {'text': 'x y'}, tok['other'])
    check('stranger PUT -> 404', s == 404, s)
    s, b, _ = call('GET', f"/api/orders/{order['id']}/special-requests", token=tok['cust'])
    check('owner GET lists the request', s == 200 and len(data(b)) == 1 and data(b)[0]['text'] == TEXT, (s, b))

    print('\n=== 3: pay ===')
    s, b, _ = call('POST', f"/api/payments/orders/{order['id']}/intent", None, tok['cust'])
    intent = data(b)
    s, b, _ = call('POST', f"/api/payments/intents/{intent['id']}/confirm", {'paymentToken': 'TEST_OK'}, tok['cust'])
    check('payment confirmed', s == 200, s)
    s, b, _ = call('GET', f"/api/orders/{order['id']}", token=tok['cust'])
    check('order CONFIRMED, total unchanged', data(b)['status'] == 'CONFIRMED'
          and float(data(b)['totalAmount']) == float(order['totalAmount']), data(b)['status'])
    s, b, _ = call('PUT', path, {'text': 'Değişiklik'}, tok['cust'])
    check('PUT after payment -> 422 SPECIAL_REQUEST_CLOSED', s == 422 and err(b) == 'SPECIAL_REQUEST_CLOSED', (s, err(b)))

    print('\n=== 4: partner list ===')
    P = f'/api/partner/organizations/{org_id}/special-requests'
    s, b, _ = call('GET', P + '?status=OPEN', token=tok['partner'])
    rows = data(b) or []
    check('partner sees the open request', s == 200 and any(r['orderItemId'] == item['id'] and r['text'] == TEXT for r in rows), (s, rows))
    row = next((r for r in rows if r['orderItemId'] == item['id']), {})
    check('fulfillmentRef is the rental id', row.get('fulfillmentRef') == item.get('fulfillmentRef'), row.get('fulfillmentRef'))
    s, b, _ = call('GET', P, token=tok['other'])
    check('stranger partner list -> 403', s == 403, s)

    print('\n=== 5: answer ===')
    s, b, _ = call('POST', P + f"/{item['id']}/answer", {'decision': 'ACCEPTED', 'note': 'Koltuk araçta olacak.'}, tok['partner'])
    check('answer 200 ACCEPTED', s == 200 and data(b)['status'] == 'ACCEPTED', (s, b))
    s, b, _ = call('POST', P + f"/{item['id']}/answer", {'decision': 'DECLINED'}, tok['partner'])
    check('second answer -> 422 SPECIAL_REQUEST_NOT_OPEN', s == 422 and err(b) == 'SPECIAL_REQUEST_NOT_OPEN', (s, err(b)))
    s, b, _ = call('GET', f"/api/orders/{order['id']}/special-requests", token=tok['cust'])
    check('customer sees ACCEPTED and the note', data(b)[0]['status'] == 'ACCEPTED'
          and data(b)[0]['answerNote'] == 'Koltuk araçta olacak.', data(b))

    print('\n=== 6: customer notification ===')
    cust_id = psql('auth_db', f"SELECT id FROM users WHERE email = '{emails['cust']}'")
    CUST_IDS.append(cust_id)
    found = ''
    for _ in range(30):
        found = psql('notification_db', f"SELECT string_agg(type, ',' ORDER BY type) FROM notifications WHERE customer_id = '{cust_id}' "
                                        f"AND subject = 'Özel isteğiniz kabul edildi'")
        if 'EMAIL' in found and 'PUSH' in found:
            break
        time.sleep(2)
    check('answer mail and app notification', 'EMAIL' in found and 'PUSH' in found, found)
    leaked = psql('notification_db', f"SELECT count(*) FROM notifications WHERE customer_id = '{cust_id}' "
                                     f"AND subject = 'Özel isteğiniz kabul edildi' AND body LIKE '%{TEXT[-6:]}%'")
    check('answer mail does not repeat the request text', leaked == '0', leaked)

    print('\n=== 7: not logged ===')
    logs = subprocess.run(['docker', 'logs', '--since', started, 'waylo-package-booking-service'], capture_output=True, text=True)
    check('request text not in the package-booking log', TEXT[-6:] not in (logs.stdout + logs.stderr))


if __name__ == '__main__':
    try:
        main()
    finally:
        ids = ','.join("'" + i + "'" for i in CUST_IDS if i)
        if ids:
            psql('notification_db', f'DELETE FROM notifications WHERE customer_id IN ({ids})')
        try:
            co.cleanup()
        except Exception as e:  # never hide a failed clean-up
            print('CLEANUP FAILED:', e)
    failed = [n for n, ok in co.results if not ok]
    print(f'\n{len(co.results) - len(failed)}/{len(co.results)} passed')
    sys.exit(1 if failed else 0)
