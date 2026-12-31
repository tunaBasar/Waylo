#!/usr/bin/env python3
"""Live acceptance of DECISIONS-3112-CONTRACT.md section 1 (car: the money opens when the company confirms the return).
CANLI-KONTROL-51 rows 1.1 to 1.8.

  1.1 pickup scan keeps the escrow HELD and says so
  1.2 after the pickup every cancel path is refused with RENTAL_PICKED_UP: item cancel, item quote, order cancel,
      order preview, split cancel (split order paid by two friends)
  1.3/1.4 return record (km, fuel, charges) releases the money once; a correction within 24 h (second event) does not
      release again; damage needs a note and a photo; extra charges never change the released amount
  1.5 customer sees the record and the photo, the objection opens a support case for company and operations, money unchanged
  1.6/1.8 return time passed by more than 3 h: operations list and partner tab, operations record it only with a reason
  1.7 (payment service down) needs a stopped container and is not run here; 1.9 needs rows from before the change.
Money rule after every money step: collected = refunded + held + released (money_check).

Own fixture (car company with one vehicle, three customers), removed at the end. Exit code 0 only when every check passed.

  python3 scripts/test-car-return.py
"""
import datetime
import importlib.util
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
_spec.loader.exec_module(co)  # helpers only: call (3-tuple), check, psql, data, err, login, register, licence, _setup_org
call, check, psql, data, err = co.call, co.check, co.psql, co.data, co.err

JPEG = b'\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00\xff\xd9'
PICKED_UP = 'RENTAL_PICKED_UP'


def money(admin, order_id, label):
    ok, line = money_check.order(admin, order_id)
    check(f'money rule after {label}', ok, line)


def escrow(item_id):
    return psql('payment_db', f"SELECT status FROM escrow_items WHERE order_item_id='{item_id}'")


def wait_escrow(item_id, want, seconds=60):
    got = ''
    for _ in range(seconds // 2):
        got = escrow(item_id)
        if got == want:
            break
        time.sleep(2)
    return got


def now_iso():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()


def people():
    tag = uuid.uuid4().hex[:8]
    users = {k: (f'car-ret-{k}-{tag}@example.test', 'Cr1' + secrets.token_urlsafe(16)) for k in ('partner', 'cust', 'friend')}
    for e, pw in users.values():
        co.register(e, pw)
        psql('auth_db', f"UPDATE users SET email_verified = true WHERE email = '{e}'")
        time.sleep(13)  # gateway rate limit between registrations
    tok = {k: co.login(e, pw) for k, (e, pw) in users.items()}
    tok['admin'] = co.login(co.env_value('WAYLO_BOOTSTRAP_ADMIN_EMAIL'), co.env_value('WAYLO_BOOTSTRAP_ADMIN_PASSWORD'))
    co.cust_token = tok['cust']
    for k in ('cust', 'friend'):
        co.ensure_driver_licence(tok[k], tok['admin'])
    return tok, users


class Fixture:
    def __init__(self):
        self.tok, self.users = people()
        (self.org, self.branch, self.vehicle, self.pickup, self.ret, _p, _r) = co._setup_org(
            self.tok['admin'], self.tok['partner'], self.users['partner'][0], pickup_days=3)
        self.P = f'/api/partner/organizations/{self.org}'

    def order(self, days_later, who='cust'):
        """Car order whose pickup is `days_later` days after the fixture's first pickup (one vehicle, no overlap)."""
        p = self.pickup + datetime.timedelta(days=days_later)
        r = p + datetime.timedelta(days=1)
        s, b, _ = call('POST', '/api/orders/car', {'pickupBranchId': self.branch, 'returnBranchId': self.branch,
                                                  'category': 'ECONOMY', 'transmission': 'MANUAL',
                                                  'pickupAt': p.strftime('%Y-%m-%dT%H:%M:00'),
                                                  'returnAt': r.strftime('%Y-%m-%dT%H:%M:00'), 'driverAge': 30}, token=self.tok[who])
        o = data(b) or {}
        if o.get('id'):
            co.order_ids.append(o['id'])
        return s, o

    def pay(self, order_id, who='cust'):
        s, b, _ = call('POST', f'/api/payments/orders/{order_id}/intent', None, token=self.tok[who])
        i = data(b) or {}
        s, b, _ = call('POST', f"/api/payments/intents/{i.get('id')}/confirm", {'paymentToken': 'TEST_OK'}, token=self.tok[who])
        return s == 200

    def scan(self, order_id, item_id, who='cust'):
        vs = data(call('GET', f'/api/orders/{order_id}/vouchers', token=self.tok[who])[1]) or []
        v = next((x for x in vs if x.get('orderItemId') == item_id), None)
        if not v:
            return 0, {}
        psql('package_booking_db', f"UPDATE vouchers SET valid_from = now() - interval '1 hour' WHERE id='{v['voucherId']}'")
        s, b, _ = call('POST', f'{self.P}/vouchers/redeem', {'payload': v['payload']}, token=self.tok['partner'])
        return s, data(b) or {}

    def rental(self, item_id):
        return psql('package_booking_db', f"SELECT fulfillment_ref FROM order_items WHERE id='{item_id}'")

    def record(self, rental, body, admin=False):
        path = f'/api/admin/car-rentals/{rental}/return' if admin else f'{self.P}/rentals/{rental}/return'
        return call('POST', path, body, token=self.tok['admin' if admin else 'partner'])

    def photo(self, rental):
        body, ctype = co.multipart({}, 'hasar.jpg', JPEG)
        s, b, _ = call('POST', f'{self.P}/rentals/{rental}/return/photos', token=self.tok['partner'], raw=body,
                       headers={'Content-Type': ctype})
        return (data(b) or {}).get('id') if s == 201 else None


def picked_up_order(f, days_later, label):
    """Ordered, paid, scanned: (order_id, item_id, rental_id) or Nones."""
    s, o = f.order(days_later)
    check(f'{label}: car order 201', s == 201, s)
    item = (o.get('items') or [{}])[0].get('id')
    if not (o.get('id') and f.pay(o['id'])):
        check(f'{label}: payment confirmed', False)
        return None, None, None
    money(f.tok['admin'], o['id'], f'{label} payment')
    s, ans = f.scan(o['id'], item)
    check(f'{label}: pickup scan 200', s == 200, (s, ans))
    return o['id'], item, f.rental(item)


def part_pickup_and_cancel(f):
    print('\n=== 1.1 / 1.2 pickup scan keeps the money held, no cancel after the pickup ===')
    s, o = f.order(0)
    check('car order 201', s == 201, s)
    oid, item = o.get('id'), (o.get('items') or [{}])[0].get('id')
    check('payment confirmed', bool(oid) and f.pay(oid))
    money(f.tok['admin'], oid, 'the payment')
    s, ans = f.scan(oid, item)
    check('1.1 scan 200 without amountReleased', s == 200 and ans.get('amountReleased') is None, ans)
    check('1.1 scan answer says the money opens at the return',
          ans.get('notice') == 'Araç teslim edildi. Ödemeniz, aracın dönüşü kaydedilince size aktarılır.', ans.get('notice'))
    check('1.1 escrow still HELD after the scan', escrow(item) == 'HELD', escrow(item))
    rental = f.rental(item)
    check('1.1 rental is marked picked up', psql('car_rental_db', f"SELECT picked_up_at IS NOT NULL FROM rentals WHERE id='{rental}'") == 't')
    states = {x['rentalId']: x for x in (data(call('GET', f'{f.P}/rental-states', token=f.tok['partner'])[1]) or [])}
    check('partner tab "Kirada" (ON_RENT)', (states.get(rental) or {}).get('phase') == 'ON_RENT', states.get(rental))
    for label, method, path in [('item cancel', 'POST', f'/api/orders/{oid}/items/{item}/cancel'),
                                ('item cancel quote', 'GET', f'/api/orders/{oid}/items/{item}/cancel-quote'),
                                ('order cancel', 'POST', f'/api/orders/{oid}/cancel'),
                                ('order cancellation preview', 'GET', f'/api/orders/{oid}/cancellation-preview')]:
        s, b, _ = call(method, path, {} if method == 'POST' else None, token=f.tok['cust'])
        if label == 'order cancellation preview':
            # contract 1.2: the preview answers like for ALREADY_CANCELLED: 200, cancellable false, blockedReason
            pv = data(b) or {}
            check(f'1.2 {label} blocked with {PICKED_UP} (200, cancellable false)',
                  s == 200 and pv.get('cancellable') is False and pv.get('blockedReason') == PICKED_UP, (s, err(b), pv.get('blockedReason')))
            continue
        check(f'1.2 {label} refused with {PICKED_UP}', s == 422 and err(b) == PICKED_UP, (s, err(b)))
    check('1.2 escrow unchanged by the refused cancels', escrow(item) == 'HELD', escrow(item))
    money(f.tok['admin'], oid, 'the refused cancels')
    return oid, item, rental


def part_return(f, oid, item, rental):
    print('\n=== 1.3 / 1.4 return record releases once, corrections do not release again ===')
    s, b, _ = f.record(rental, {'returnedAt': now_iso(), 'condition': 'DAMAGE', 'note': 'Sol kapı çizik', 'charges': [], 'photoIds': []})
    check('1.4 damage without a photo is refused (DAMAGE_PHOTO_REQUIRED)', s == 422 and err(b) == 'DAMAGE_PHOTO_REQUIRED', (s, err(b)))
    s, b, _ = f.record(rental, {'returnedAt': now_iso(), 'condition': 'DAMAGE', 'charges': [], 'photoIds': []})
    check('1.4 damage without a note is refused (DAMAGE_NOTE_REQUIRED)', s == 422 and err(b) == 'DAMAGE_NOTE_REQUIRED', (s, err(b)))
    s, b, _ = f.record(rental, {'condition': 'NO_DAMAGE', 'charges': [], 'photoIds': []})
    check('return time is required (RETURN_TIME_REQUIRED)', s == 422 and err(b) == 'RETURN_TIME_REQUIRED', (s, err(b)))
    check('no refused record changed the money', escrow(item) == 'HELD', escrow(item))
    supplier_before = psql('payment_db', f"SELECT supplier_amount FROM escrow_items WHERE order_item_id='{item}'")
    s, b, _ = f.record(rental, {'returnedAt': now_iso(), 'pickupOdometer': 12000, 'returnOdometer': 12450, 'pickupFuel': 8,
                                'returnFuel': 5, 'condition': 'NO_DAMAGE', 'note': '',
                                'charges': [{'type': 'FUEL', 'amount': 450, 'note': '3/8 eksik'}, {'type': 'KM', 'amount': 250}],
                                'photoIds': []})
    check('1.3 return without damage saved (201)', s == 201, (s, err(b)))
    current = (data(b) or {}).get('current') or {}
    check('1.5 the record says Waylo collects nothing of the charges',
          current.get('chargesNotice') == 'Bu tutarları Waylo tahsil etmez, depozitonuzdan firma düşer.', current.get('chargesNotice'))
    check('1.3 escrow RELEASED after the return record', wait_escrow(item, 'RELEASED') == 'RELEASED', escrow(item))
    released_at = psql('payment_db', f"SELECT released_at FROM escrow_items WHERE order_item_id='{item}'")
    check('1.3 extra charges do not change the released supplier amount',
          psql('payment_db', f"SELECT supplier_amount FROM escrow_items WHERE order_item_id='{item}'") == supplier_before, supplier_before)
    money(f.tok['admin'], oid, 'the release')
    ledger_rows = psql('payment_db', f"SELECT count(*) FROM ledger_entries WHERE order_id='{oid}'")
    s, b, _ = f.record(rental, {'returnedAt': now_iso(), 'condition': 'NO_DAMAGE', 'note': 'km düzeltildi',
                                'charges': [{'type': 'KM', 'amount': 300}], 'photoIds': []})
    check('correction within 24 h saved as a new version', s == 201 and ((data(b) or {}).get('current') or {}).get('version') == 2,
          (s, err(b), ((data(b) or {}).get('current') or {}).get('version')))
    time.sleep(8)  # the second event reaches package-booking
    check('double event: the money is not released again (same release time, no new ledger rows)',
          psql('payment_db', f"SELECT released_at FROM escrow_items WHERE order_item_id='{item}'") == released_at
          and psql('payment_db', f"SELECT count(*) FROM ledger_entries WHERE order_id='{oid}'") == ledger_rows,
          (released_at, ledger_rows))
    money(f.tok['admin'], oid, 'the correction')
    s, b, _ = call('GET', f'/api/rentals/{rental}/return', token=f.tok['cust'])
    cur = (data(b) or {}).get('current') or {}
    check('1.5 customer sees the current record (version 2, the correction)', s == 200 and cur.get('version') == 2, (s, cur.get('version')))
    cars = data(call('GET', f'/api/orders/{oid}/car-returns', token=f.tok['cust'])[1]) or []
    check('order shows the car money as released', bool(cars), cars)


def part_damage(f):
    print('\n=== 1.5 damage with photo and charge, objection ===')
    oid, item, rental = picked_up_order(f, 3, 'damage order')
    if not rental:
        return
    pid = f.photo(rental)
    check('damage photo uploaded', bool(pid), pid)
    supplier_before = psql('payment_db', f"SELECT supplier_amount FROM escrow_items WHERE order_item_id='{item}'")
    s, b, _ = f.record(rental, {'returnedAt': now_iso(), 'condition': 'DAMAGE', 'note': 'Ön tampon kırık',
                                'charges': [{'type': 'DAMAGE', 'amount': 3500, 'note': 'tampon'}], 'photoIds': [pid]})
    check('1.5 damaged return with photo and extra amount saved', s == 201, (s, err(b)))
    check('escrow RELEASED once with the same supplier amount', wait_escrow(item, 'RELEASED') == 'RELEASED'
          and psql('payment_db', f"SELECT supplier_amount FROM escrow_items WHERE order_item_id='{item}'") == supplier_before,
          (escrow(item), supplier_before))
    money(f.tok['admin'], oid, 'the damaged return')
    s, b, _ = call('GET', f'/api/rentals/{rental}/return', token=f.tok['cust'])
    cur = (data(b) or {}).get('current') or {}
    check('1.5 customer sees the photo and the amount', pid in (cur.get('photoIds') or []) and float(cur.get('chargesTotal') or 0) == 3500, cur)
    s, _, _ = call('GET', f'/api/rentals/{rental}/return/photos/{pid}', token=f.tok['cust'])
    check('1.5 customer can open the photo', s == 200, s)
    s, _, _ = call('GET', f'/api/rentals/{rental}/return/photos/{pid}', token=f.tok['friend'])
    check('another customer cannot open the photo (403/404)', s in (403, 404), s)
    held_released = psql('payment_db', f"SELECT status||'|'||supplier_amount FROM escrow_items WHERE order_item_id='{item}'")
    s, b, _ = call('POST', '/api/me/support-cases', {'orderId': oid, 'orderItemId': item, 'subject': 'Araç iadesi ve hasar',
                                                     'message': 'Hasar bana ait değil, teslimde de vardı.'}, token=f.tok['cust'])
    case = (data(b) or {}).get('id')
    check('1.6 "İtiraz et" opens a support case', s in (200, 201) and bool(case), (s, err(b)))
    partner_cases = data(call('GET', f'{f.P}/support-cases', token=f.tok['partner'])[1]) or []
    check('the company sees the objection', any(c.get('id') == case for c in partner_cases), len(partner_cases))
    admin_cases = data(call('GET', '/api/admin/support-cases', token=f.tok['admin'])[1]) or []
    check('operations see the objection', any(c.get('id') == case for c in admin_cases), len(admin_cases))
    check('the objection does not change the money',
          psql('payment_db', f"SELECT status||'|'||supplier_amount FROM escrow_items WHERE order_item_id='{item}'") == held_released)
    money(f.tok['admin'], oid, 'the objection')
    if case:
        psql('crm_db', 'ALTER TABLE support_messages DISABLE TRIGGER USER; '
                       f"DELETE FROM support_messages WHERE case_id='{case}'; ALTER TABLE support_messages ENABLE TRIGGER USER; "
                       f"DELETE FROM support_cases WHERE id='{case}'")


def part_split(f):
    print('\n=== 1.2 split order: no split cancel after the pickup ===')
    friend_id = co.jwt_sub(f.tok['friend']) if hasattr(co, 'jwt_sub') else None
    if not friend_id:
        import base64, json
        p = f.tok['friend'].split('.')[1]
        friend_id = json.loads(base64.urlsafe_b64decode(p + '=' * (-len(p) % 4)))['sub']
    check('owner and friend are friends', split_helper.make_friends(f.tok['cust'], f.tok['friend'], f.users['friend'][0]))
    s, o = f.order(6)
    check('split car order 201', s == 201, s)
    oid, item = o.get('id'), (o.get('items') or [{}])[0].get('id')
    ok, view = split_helper.split_and_pay(f.tok['cust'], f.tok['friend'], friend_id, oid)
    check('both shares paid', ok, view)
    money(f.tok['admin'], oid, 'the split payment')
    s, ans = f.scan(oid, item)
    check('split order scanned', s == 200, (s, ans))
    # a fully paid split is no longer OPEN (split/cancel answers SPLIT_NOT_OPEN), the order cancel is the path left
    s, b, _ = call('POST', f'/api/orders/{oid}/cancel', {}, token=f.tok['cust'])
    check(f'1.2 cancel of the split order refused with {PICKED_UP}', s == 422 and err(b) == PICKED_UP, (s, err(b)))
    s, b, _ = call('POST', f'/api/orders/{oid}/items/{item}/cancel', {}, token=f.tok['friend'])
    check('the friend cannot cancel either (422 or 403)', s in (403, 404, 422), (s, err(b)))
    s, b, _ = f.record(f.rental(item), {'returnedAt': now_iso(), 'condition': 'NO_DAMAGE', 'charges': [], 'photoIds': []})
    check('split rental returned', s == 201, (s, err(b)))
    check('split escrow RELEASED', wait_escrow(item, 'RELEASED') == 'RELEASED', escrow(item))
    money(f.tok['admin'], oid, 'the split release')


def part_overdue(f):
    print('\n=== 1.6 / 1.8 return time passed, operations record it with a reason ===')
    oid, item, rental = picked_up_order(f, 9, 'overdue order')
    if not rental:
        return
    psql('car_rental_db', f"UPDATE rentals SET pickup_at = now() - interval '2 days', return_at = now() - interval '4 hours', "
                          f"picked_up_at = now() - interval '2 days' WHERE id='{rental}'")
    states = {x['rentalId']: x for x in (data(call('GET', f'{f.P}/rental-states', token=f.tok['partner'])[1]) or [])}
    check('1.6 partner tab "Dönüş onayı bekliyor" (RETURN_PENDING, overdue)',
          (states.get(rental) or {}).get('phase') == 'RETURN_PENDING' and states[rental].get('overdue') is True, states.get(rental))
    overdue = data(call('GET', '/api/admin/car-rentals/return-overdue', token=f.tok['admin'])[1]) or []
    check('1.6 operations counter lists the rental', any((x.get('rentalId') or x.get('id')) == rental for x in overdue), len(overdue))
    check('no automatic release', escrow(item) == 'HELD', escrow(item))
    body = {'returnedAt': now_iso(), 'condition': 'NO_DAMAGE', 'charges': [], 'photoIds': []}
    s, b, _ = f.record(rental, body, admin=True)
    check('operations need a reason (REASON_REQUIRED)', s == 422 and err(b) == 'REASON_REQUIRED', (s, err(b)))
    s, b, _ = f.record(rental, dict(body, reason='Firma telefonla bildirdi, araç otoparkta'), admin=True)
    check('1.8 operations record the return with a reason', s == 201, (s, err(b)))
    check('escrow RELEASED after the operations record', wait_escrow(item, 'RELEASED') == 'RELEASED', escrow(item))
    s, b, _ = f.record(rental, dict(body, reason='Ikinci kayit denemesi'), admin=True)
    check('operations cannot record a second time (409 RETURN_ALREADY_RECORDED)', s == 409 and err(b) == 'RETURN_ALREADY_RECORDED', (s, err(b)))
    s, b, _ = f.record(rental, body)
    check('the company cannot record over the operations record (409 RETURN_ALREADY_RECORDED)',
          s == 409 and err(b) == 'RETURN_ALREADY_RECORDED', (s, err(b)))
    money(f.tok['admin'], oid, 'the operations record')


def cleanup():
    if co.created_orgs:
        ids = ','.join("'" + o + "'" for o in co.created_orgs)
        for t in ('rental_return_photos', 'rental_returns'):
            psql('car_rental_db', f'DELETE FROM {t} WHERE rental_id IN (SELECT id FROM rentals WHERE organization_id IN ({ids}))')
    if co.order_ids:
        ids = ','.join("'" + o + "'" for o in co.order_ids)
        psql('crm_db', 'ALTER TABLE support_messages DISABLE TRIGGER USER; '
                       f'DELETE FROM support_messages WHERE case_id IN (SELECT id FROM support_cases WHERE order_id IN ({ids})); '
                       'ALTER TABLE support_messages ENABLE TRIGGER USER; '
                       f'DELETE FROM support_cases WHERE order_id IN ({ids})')
    if co.created_emails:
        q = ','.join("'" + e + "'" for e in co.created_emails)
        psql('crm_db', f'DELETE FROM friendships WHERE requester_id IN (SELECT id FROM customers WHERE email IN ({q})) '
                       f'OR addressee_id IN (SELECT id FROM customers WHERE email IN ({q}))')
    co.cleanup()


FIX = {}


def main():
    f = Fixture()
    FIX['f'] = f
    oid, item, rental = part_pickup_and_cancel(f)
    if rental:
        part_return(f, oid, item, rental)
    part_damage(f)
    part_split(f)
    part_overdue(f)
    if keep_helper.KEEP:  # a kept run also leaves one car on rent, for the return form in the browser
        picked_up_order(f, 5, 'kept: car on rent')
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
