#!/usr/bin/env python3
"""Live acceptance of DECISIONS-3112-CONTRACT.md section 2 (car order while the licence is under review, foreign licences).
CANLI-KONTROL-51 rows 2.1 to 2.6.

  2.1 a PENDING licence may order when the pickup is more than 24 h away, the rental remembers pending + deadline
  2.2 pickup within 24 h without approval: DRIVER_LICENCE_PENDING; the pickup scan refuses an unapproved rental
  2.3 approval clears the pending mark
  2.4 rejection, new upload, approval: the order goes on
  2.5 deadline passed (moved in the database) without approval: only the car is cancelled, full refund, in a split order
      every payer gets the own share back
  2.6 foreign licence: country DE, class OTHER, the reviewer must choose B or BE
Money rule after every money step: collected = refunded + held + released (money_check).

Own fixture (car company, five customers), removed at the end. Exit code 0 only when every check passed.

  python3 scripts/test-licence-wait.py
"""
import base64
import datetime
import importlib.util
import json
import pathlib
import secrets
import sys
import time
import uuid

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import money_check  # noqa: E402
import split_helper  # noqa: E402
import keep_helper  # noqa: E402

_spec = importlib.util.spec_from_file_location('car_base', HERE / 'test-car-order.py')
co = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(co)
call, check, psql, data, err = co.call, co.check, co.psql, co.data, co.err

JPEG = b'\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00\xff\xd9'
IST = datetime.timezone(datetime.timedelta(hours=3))


def sub(token):
    p = token.split('.')[1]
    return json.loads(base64.urlsafe_b64decode(p + '=' * (-len(p) % 4)))['sub']


def upload(token, country=None, licence_class='B', birth='1988-04-02', issue='2009-06-01'):
    """Multipart licence upload; the licence is PENDING afterwards. The user is remembered for the KVKK cleanup."""
    co.licensed[sub(token)] = token
    boundary = '----l' + uuid.uuid4().hex
    fields = {'fullName': 'Test Surucu', 'licenceClass': licence_class, 'birthDate': birth, 'issueDate': issue,
              'expiryDate': '2044-06-01'}
    if country:
        fields['country'] = country
    parts = [f'--{boundary}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode() for k, v in fields.items()]
    for side in ('front', 'back'):
        parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="{side}"; filename="{side}.jpg"\r\n'
                     f'Content-Type: image/jpeg\r\n\r\n'.encode() + JPEG + b'\r\n')
    parts.append(f'--{boundary}--\r\n'.encode())
    s, b, _ = call('POST', '/api/driver-licence', token=token, raw=b''.join(parts),
                   headers={'Content-Type': 'multipart/form-data; boundary=' + boundary})
    return s, data(b) or {}


def pending_id(admin, user_id, country=None):
    q = '/api/admin/driver-licences?status=PENDING' + (f'&country={country}' if country else '')
    rows = data(call('GET', q, token=admin)[1]) or []
    return next((x['id'] for x in rows if x.get('userId') == user_id), None)


def money(admin, order_id, label):
    ok, line = money_check.order(admin, order_id)
    check(f'money rule after {label}', ok, line)


class Fixture:
    def __init__(self):
        tag = uuid.uuid4().hex[:8]
        self.users = {k: (f'lic-{k}-{tag}@example.test', 'Lw1' + secrets.token_urlsafe(16))
                      for k in ('partner', 'new', 'again', 'late', 'friend', 'foreign')}
        for e, pw in self.users.values():
            co.register(e, pw)
            psql('auth_db', f"UPDATE users SET email_verified = true WHERE email = '{e}'")
            time.sleep(13)
        self.tok = {k: co.login(e, pw) for k, (e, pw) in self.users.items()}
        self.tok['admin'] = co.login(co.env_value('WAYLO_BOOTSTRAP_ADMIN_EMAIL'), co.env_value('WAYLO_BOOTSTRAP_ADMIN_PASSWORD'))
        co.cust_token = self.tok['new']
        (self.org, self.branch, _v, self.pickup, _r, _p, _rs) = co._setup_org(
            self.tok['admin'], self.tok['partner'], self.users['partner'][0], pickup_days=5)
        self.P = f'/api/partner/organizations/{self.org}'

    def order(self, who, pickup):
        ret = pickup + datetime.timedelta(days=1)
        s, b, _ = call('POST', '/api/orders/car', {'pickupBranchId': self.branch, 'returnBranchId': self.branch,
                                                  'category': 'ECONOMY', 'transmission': 'MANUAL',
                                                  'pickupAt': pickup.strftime('%Y-%m-%dT%H:%M:00'),
                                                  'returnAt': ret.strftime('%Y-%m-%dT%H:%M:00'), 'driverAge': 30}, token=self.tok[who])
        o = data(b) or {}
        if o.get('id'):
            co.order_ids.append(o['id'])
        return s, b, o

    def pay(self, who, order_id):
        s, b, _ = call('POST', f'/api/payments/orders/{order_id}/intent', None, token=self.tok[who])
        i = data(b) or {}
        s, b, _ = call('POST', f"/api/payments/intents/{i.get('id')}/confirm", {'paymentToken': 'TEST_OK'}, token=self.tok[who])
        return s == 200

    def rental_of(self, order):
        item = (order.get('items') or [{}])[0].get('id')
        return item, psql('package_booking_db', f"SELECT fulfillment_ref FROM order_items WHERE id='{item}'")

    def rental_view(self, who, rental):
        return data(call('GET', f'/api/rentals/{rental}', token=self.tok[who])[1]) or {}


def within_24h():
    """A pickup between 4 and 23 hours ahead inside the branch hours (09:00 to 19:00 Istanbul)."""
    t = datetime.datetime.now(IST).replace(minute=0, second=0, microsecond=0) + datetime.timedelta(hours=4)
    while not (9 <= t.hour <= 19):
        t += datetime.timedelta(hours=1)
    return t


def part_pending_order(f):
    print('\n=== 2.1 / 2.2 / 2.3 pending licence: order before the 24 h line, approval clears it ===')
    s, lic = upload(f.tok['new'])
    check('licence uploaded, status PENDING', s == 200 and lic.get('status') == 'PENDING', (s, lic.get('status')))
    pickup = f.pickup + datetime.timedelta(days=0)
    s, b, o = f.order('new', pickup)
    check('2.1 car order with a pending licence and pickup in 5 days is 201', s == 201, (s, err(b)))
    if not o.get('id'):
        return
    check('order paid', f.pay('new', o['id']))
    money(f.tok['admin'], o['id'], 'the payment with a pending licence')
    item, rental = f.rental_of(o)
    view = f.rental_view('new', rental)
    deadline = pickup.astimezone(datetime.timezone.utc) - datetime.timedelta(hours=24)
    got = view.get('licenceDeadlineAt') or ''
    check('2.1 rental remembers the pending licence and the deadline (pickup minus 24 h)', view.get('licencePending') is True
          and got.startswith(deadline.strftime('%Y-%m-%dT%H:%M')), (view.get('licencePending'), got, deadline.isoformat()))
    s, b, _ = f.order('new', within_24h())
    check('2.2 pickup within 24 h without approval: DRIVER_LICENCE_PENDING', s == 422 and err(b) == 'DRIVER_LICENCE_PENDING', (s, err(b)))
    vs = data(call('GET', f"/api/orders/{o['id']}/vouchers", token=f.tok['new'])[1]) or []
    if vs:
        psql('package_booking_db', f"UPDATE vouchers SET valid_from = now() - interval '1 hour' WHERE id='{vs[0]['voucherId']}'")
        s, b, _ = call('POST', f'{f.P}/vouchers/redeem', {'payload': vs[0]['payload']}, token=f.tok['partner'])
        check('2.3 the pickup scan refuses a rental without an approved licence', s in (409, 422), (s, err(b)))
        check('the refused scan keeps the money held', psql('payment_db', f"SELECT status FROM escrow_items WHERE order_item_id='{item}'") == 'HELD')
    lid = pending_id(f.tok['admin'], sub(f.tok['new']))
    queue = data(call('GET', '/api/admin/driver-licences?status=PENDING', token=f.tok['admin'])[1]) or []
    check('the licence waits in the operations queue', bool(lid), len(queue))
    s, b, _ = call('POST', f'/api/admin/driver-licences/{lid}/approve', None, token=f.tok['admin'])
    check('operations approve the licence', s == 200, (s, err(b)))
    time.sleep(3)
    view = f.rental_view('new', rental)
    check('2.3 the rental is no longer pending after the approval', view.get('licencePending') is False, view.get('licencePending'))
    check('the order stays confirmed', psql('package_booking_db', f"SELECT status FROM orders WHERE id='{o['id']}'") == 'CONFIRMED')
    money(f.tok['admin'], o['id'], 'the approval')


def part_reject_again(f):
    print('\n=== 2.4 rejection, new upload, approval ===')
    upload(f.tok['again'])
    s, b, o = f.order('again', f.pickup + datetime.timedelta(days=2))
    check('order with a pending licence', s == 201, (s, err(b)))
    if not o.get('id'):
        return
    check('order paid', f.pay('again', o['id']))
    item, rental = f.rental_of(o)
    lid = pending_id(f.tok['admin'], sub(f.tok['again']))
    s, b, _ = call('POST', f'/api/admin/driver-licences/{lid}/reject', {'reason': 'Ön yüz okunmuyor'}, token=f.tok['admin'])
    check('operations reject with a reason', s == 200, (s, err(b)))
    check('after the rejection the rental is still pending, nothing cancelled',
          f.rental_view('again', rental).get('licencePending') is True
          and psql('payment_db', f"SELECT status FROM escrow_items WHERE order_item_id='{item}'") == 'HELD')
    s, lic = upload(f.tok['again'])
    check('the customer uploads again (PENDING)', s == 200 and lic.get('status') == 'PENDING', (s, lic.get('status')))
    lid = pending_id(f.tok['admin'], sub(f.tok['again']))
    s, b, _ = call('POST', f'/api/admin/driver-licences/{lid}/approve', None, token=f.tok['admin'])
    check('the new upload is approved', s == 200, (s, err(b)))
    time.sleep(3)
    check('2.4 the order goes on: rental not pending, escrow held, order confirmed',
          f.rental_view('again', rental).get('licencePending') is False
          and psql('payment_db', f"SELECT status FROM escrow_items WHERE order_item_id='{item}'") == 'HELD'
          and psql('package_booking_db', f"SELECT status FROM orders WHERE id='{o['id']}'") == 'CONFIRMED')
    money(f.tok['admin'], o['id'], 'the second approval')


def part_deadline(f):
    print('\n=== 2.5 deadline without approval in a split order: only the car, full refund to every payer ===')
    upload(f.tok['late'])
    check('late customer and friend are friends', split_helper.make_friends(f.tok['late'], f.tok['friend'], f.users['friend'][0]))
    s, b, o = f.order('late', f.pickup + datetime.timedelta(days=4))
    check('order with a pending licence', s == 201, (s, err(b)))
    if not o.get('id'):
        return
    ok, view = split_helper.split_and_pay(f.tok['late'], f.tok['friend'], sub(f.tok['friend']), o['id'])
    check('both shares paid', ok, view)
    money(f.tok['admin'], o['id'], 'the split payment')
    item, rental = f.rental_of(o)
    psql('car_rental_db', f"UPDATE rentals SET licence_deadline_at = now() - interval '1 minute' WHERE id='{rental}'")
    esc = ''
    for _ in range(60):  # the deadline job runs every minute, then the outbox, Kafka and the refund job
        esc = psql('payment_db', f"SELECT status FROM escrow_items WHERE order_item_id='{item}'")
        if esc == 'REFUNDED':
            break
        time.sleep(3)
    check('2.5 the car escrow is REFUNDED after the deadline', esc == 'REFUNDED', esc)
    check('the rental is cancelled with the licence reason',
          (psql('car_rental_db', f"SELECT status||'|'||coalesce(cancel_reason,'') FROM rentals WHERE id='{rental}'") or '').startswith('CANCELLED|'),
          psql('car_rental_db', f"SELECT status||'|'||coalesce(cancel_reason,'') FROM rentals WHERE id='{rental}'"))
    _s, m = money_check._get(f"/api/admin/ledger/orders/{o['id']}", f.tok['admin'])
    pays = [(p.get('payerId'), p.get('amount'), p.get('refundedAmount')) for p in ((m or {}).get('payments') or [])
            if p.get('status') not in ('CANCELLED', 'FAILED')]
    check('2.5 every payer got the own share back in full', len(pays) == 2 and all(float(a or 0) == float(r or 0) > 0 for _, a, r in pays), pays)
    money(f.tok['admin'], o['id'], 'the deadline refund')
    lid = pending_id(f.tok['admin'], sub(f.tok['late']))
    if lid:
        call('POST', f'/api/admin/driver-licences/{lid}/approve', None, token=f.tok['admin'])
        time.sleep(3)
        check('a late approval does not bring the cancelled car back',
              psql('car_rental_db', f"SELECT status FROM rentals WHERE id='{rental}'") == 'CANCELLED'
              and psql('payment_db', f"SELECT status FROM escrow_items WHERE order_item_id='{item}'") == 'REFUNDED')
        money(f.tok['admin'], o['id'], 'the late approval')


def part_foreign(f):
    print('\n=== 2.6 foreign licence: country and class "Diğer" ===')
    s, lic = upload(f.tok['foreign'], country='DE', licence_class='OTHER')
    check('foreign licence uploaded with country DE and class OTHER', s == 200 and lic.get('status') == 'PENDING'
          and lic.get('country') == 'DE', (s, lic.get('status'), lic.get('country')))
    s, lic2 = upload(f.tok['foreign'], country='TR', licence_class='OTHER')
    check('class OTHER is refused for a Turkish licence', s in (400, 422), (s, lic2))
    upload(f.tok['foreign'], country='DE', licence_class='OTHER')
    lid = pending_id(f.tok['admin'], sub(f.tok['foreign']), country='DE')
    check('the admin list filters by country', bool(lid))
    s, b, _ = call('POST', f'/api/admin/driver-licences/{lid}/approve', None, token=f.tok['admin'])
    check('operations cannot approve without choosing B or BE (LICENCE_CLASS_REQUIRED)',
          s == 400 and err(b) == 'LICENCE_CLASS_REQUIRED', (s, err(b)))
    s, b, _ = call('POST', f'/api/admin/driver-licences/{lid}/approve', {'licenceClass': 'B'}, token=f.tok['admin'])
    check('approved with class B', s == 200, (s, err(b)))
    mine = data(call('GET', '/api/driver-licence', token=f.tok['foreign'])[1]) or {}
    check('the licence is APPROVED with class B and country DE', mine.get('status') == 'APPROVED' and mine.get('licenceClass') == 'B'
          and mine.get('country') == 'DE', mine)


def cleanup():
    if co.order_ids:
        ids = ','.join("'" + o + "'" for o in co.order_ids)
        psql('package_booking_db', f'DELETE FROM car_licence_refunds WHERE rental_id IN (SELECT fulfillment_ref FROM order_items '
                                   f'WHERE order_id IN ({ids}))')
    if co.created_emails:
        q = ','.join("'" + e + "'" for e in co.created_emails)
        psql('crm_db', f'DELETE FROM friendships WHERE requester_id IN (SELECT id FROM customers WHERE email IN ({q})) '
                       f'OR addressee_id IN (SELECT id FROM customers WHERE email IN ({q}))')
    co.cleanup()


FIX = {}


def main():
    f = Fixture()
    FIX['f'] = f
    part_pending_order(f)
    part_reject_again(f)
    part_deadline(f)
    part_foreign(f)
    ok, line = money_check.orders(f.tok['admin'], co.order_ids)
    check('money rule over every order of this run', ok, line)


if __name__ == '__main__':
    MODS = {'co': co, 'main': globals()}
    if keep_helper.REMOVE is not None:  # --remove TAG: clean what a --keep run left
        kept = keep_helper.restore(__file__, MODS)
        cleanup()
        keep_helper.done(kept)
        sys.exit(0)
    try:
        main()
    finally:
        if keep_helper.KEEP:
            keep_helper.save(__file__, MODS, FIX['f'].users if FIX else {})
        else:
            cleanup()
    failed = [n for n, ok in co.results if not ok]
    print(f"\nRESULT: {len(co.results) - len(failed)} passed, {len(failed)} failed")
    sys.exit(1 if failed else 0)
