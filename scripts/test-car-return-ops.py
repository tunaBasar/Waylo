#!/usr/bin/env python3
"""Live acceptance of the CANLI-KONTROL-51 rows of DECISIONS-3112 section 1 that need time or a stopped service.

  1.9 a rental scanned before the change (the scan released the money at once): the pickup scan, then the release the old
      scan did (/internal/escrow-items/{id}/release); recording the return later releases nothing a second time
      (same released_at, same ledger rows, money rule)
  1.8 (--reminder) return time passed 3 h ago without a record: partner tab and operations counter, then the hourly reminder
      (cron at :15 Europe/Istanbul) mails the company once: three rentals, one due, one with 5 reminders already, one
      reminded less than 24 h ago; only the first gets a reminder (return_reminders_sent 1, a partner decision event)
  1.7 (--payment-down) the payment service is stopped while the company records the return: the record is saved, the money
      state is RELEASING ("Para açılıyor"), after the restart the job releases the escrow item exactly once
      Stops and starts the container waylo-payment-service: only in a window agreed with the coordinator.

  python3 scripts/test-car-return-ops.py                       # 1.9 only
  python3 scripts/test-car-return-ops.py --reminder --payment-down
  python3 scripts/test-car-return-ops.py --reminder --skip-wait   # the part after the reminder run, in 2 minutes
"""
import datetime
import importlib.util
import pathlib
import subprocess
import sys
import time

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import money_check  # noqa: E402
import service_token  # noqa: E402

_spec = importlib.util.spec_from_file_location('car_return', HERE / 'test-car-return.py')
cr = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(cr)
co = cr.co
call, check, psql, data, err = co.call, co.check, co.psql, co.data, co.err
PAY = 'http://localhost:8087'
IST = datetime.timezone(datetime.timedelta(hours=3))


def ledger_rows(oid):
    return psql('payment_db', f"SELECT count(*) FROM ledger_entries WHERE order_id='{oid}'")


def body():
    return {'returnedAt': cr.now_iso(), 'condition': 'NO_DAMAGE', 'charges': [], 'photoIds': []}


def car_money(f, oid, item):
    rows = data(call('GET', f'/api/orders/{oid}/car-returns', token=f.tok['cust'])[1]) or []
    return next((x.get('state') for x in rows if x.get('orderItemId') == item), None)


def part_legacy(f):
    print('\n=== 1.9 rental scanned before the change: no second release ===')
    oid, item, rental = cr.picked_up_order(f, 2, 'old rental')
    if not rental:
        return
    s, b, _ = call('POST', f'/internal/escrow-items/{item}/release', None, base=PAY,
                   headers=service_token.headers('package-booking-service', 'payment-service'))
    check('the old scan release (as before the change) is 200', s == 200, (s, err(b)))
    released_at = psql('payment_db', f"SELECT released_at FROM escrow_items WHERE order_item_id='{item}'")
    rows = ledger_rows(oid)
    check('escrow RELEASED by the old path', cr.escrow(item) == 'RELEASED', cr.escrow(item))
    cr.money(f.tok['admin'], oid, 'the old release')
    s, b, _ = f.record(rental, body())
    check('the company records the return of the old rental', s == 201, (s, err(b)))
    time.sleep(10)  # outbox, Kafka, package-booking consumer
    check('1.9 no second release: same released_at, same ledger rows',
          psql('payment_db', f"SELECT released_at FROM escrow_items WHERE order_item_id='{item}'") == released_at
          and ledger_rows(oid) == rows, (released_at, rows, ledger_rows(oid)))
    check('the money state of the item is RELEASED', car_money(f, oid, item) == 'RELEASED', car_money(f, oid, item))
    cr.money(f.tok['admin'], oid, 'the return of the old rental')


def overdue(rental, sent=0, reminded_hours_ago=None):
    at = 'NULL' if reminded_hours_ago is None else f"now() - interval '{reminded_hours_ago} hours'"
    psql('car_rental_db', f"UPDATE rentals SET pickup_at = now() - interval '2 days', return_at = now() - interval '4 hours', "
                          f"picked_up_at = now() - interval '2 days', return_reminders_sent = {sent}, return_reminder_at = {at} "
                          f"WHERE id='{rental}'")


def part_reminder(f):
    print('\n=== 1.8 overdue return: partner, operations, one reminder mail per day, at most 5 ===')
    made = []
    for days, label in ((4, 'due'), (6, 'five sent'), (8, 'reminded 1 h ago')):
        oid, item, rental = cr.picked_up_order(f, days, f'overdue rental ({label})')
        made.append((label, oid, item, rental))
    if not all(r for *_x, r in made):
        return
    overdue(made[0][3])
    overdue(made[1][3], sent=5, reminded_hours_ago=30)
    overdue(made[2][3], sent=1, reminded_hours_ago=1)
    states = {x['rentalId']: x for x in (data(call('GET', f'{f.P}/rental-states', token=f.tok['partner'])[1]) or [])}
    check('partner tab "Dönüş onayı bekliyor" for all three', all((states.get(r) or {}).get('phase') == 'RETURN_PENDING'
                                                                 and states[r].get('overdue') is True for *_x, r in made),
          [(states.get(r) or {}).get('phase') for *_x, r in made])
    ops = {(x.get('rentalId') or x.get('id')): x for x in data(call('GET', '/api/admin/car-rentals/return-overdue', token=f.tok['admin'])[1]) or []}
    check('operations counter lists all three with the reminders sent', all(r in ops for *_x, r in made)
          and [ops[r].get('remindersSent') for *_x, r in made] == [0, 5, 1], [(ops.get(r) or {}).get('remindersSent') for *_x, r in made])
    now = datetime.datetime.now(IST)
    run = now.replace(minute=15, second=0, microsecond=0)
    if run <= now:
        run += datetime.timedelta(hours=1)
    wait = (run - now).total_seconds() + 60
    skip = '--skip-wait' in sys.argv
    if not skip:
        print(f'  waiting {int(wait)} s for the reminder run at {run:%H:%M} Istanbul')
        time.sleep(wait)
    # the access tokens (about 30 min) ran out during the wait: log in again
    for k, (e, pw) in f.users.items():
        f.tok[k] = co.login(e, pw)
    f.tok['admin'] = co.login(co.env_value('WAYLO_BOOTSTRAP_ADMIN_EMAIL'), co.env_value('WAYLO_BOOTSTRAP_ADMIN_PASSWORD'))
    if skip:
        print('  --skip-wait: the reminder run itself is not checked, only the operations record after it')
    sent = None if skip else [psql('car_rental_db', f"SELECT return_reminders_sent FROM rentals WHERE id='{r}'") for *_x, r in made]
    if not skip:
        check('1.8 the reminder run mails only the due rental (1, 5, 1)', sent == ['1', '5', '1'], sent)
    if not skip:
        ev = psql('car_rental_db', f"SELECT count(*) FROM outbox_event WHERE payload::text LIKE '%{made[0][3]}/return%'")
        check('a reminder event for the company of the due rental', ev not in (None, '', '0'), ev)
    check('no automatic release', all(cr.escrow(i) == 'HELD' for _l, _o, i, _r in made), [cr.escrow(i) for _l, _o, i, _r in made])
    for _l, oid, item, rental in made:
        s, b, _ = f.record(rental, dict(body(), reason='Kabul testi, operasyon kaydı'), admin=True)
        check('operations record the overdue return', s == 201, (s, err(b)))
        check('escrow RELEASED after the operations record', cr.wait_escrow(item, 'RELEASED') == 'RELEASED', cr.escrow(item))
        cr.money(f.tok['admin'], oid, 'the operations record')


def docker(*args):
    r = subprocess.run(['docker', *args], capture_output=True, text=True)
    return r.returncode == 0, (r.stdout + r.stderr).strip()[:200]


def payment_up():
    for _ in range(60):
        try:
            s, _b, _ = call('GET', '/actuator/health', base=PAY)
            if s == 200:
                return True
        except Exception:  # noqa: BLE001
            pass
        time.sleep(3)
    return False


def part_payment_down(f):
    print('\n=== 1.7 payment service stopped while the return is saved ===')
    oid, item, rental = cr.picked_up_order(f, 10, 'rental for the stopped payment service')
    if not rental:
        return
    rows = ledger_rows(oid)
    ok, out = docker('stop', 'waylo-payment-service')
    check('payment service stopped', ok, out)
    try:
        s, b, _ = f.record(rental, body())
        check('the return is saved while payment is down', s == 201, (s, err(b)))
        time.sleep(15)
        check('1.7 money state RELEASING ("Para açılıyor")', car_money(f, oid, item) == 'RELEASING', car_money(f, oid, item))
    finally:
        ok, out = docker('start', 'waylo-payment-service')
        check('payment service started again', ok, out)
    check('payment service healthy again', payment_up())
    check('after the restart the escrow item is RELEASED', cr.wait_escrow(item, 'RELEASED', seconds=180) == 'RELEASED', cr.escrow(item))
    time.sleep(70)  # one more job round: nothing more may happen
    check('1.7 released exactly once (one release in the ledger)', psql('payment_db', f"SELECT count(*) FROM escrow_items WHERE "
          f"order_item_id='{item}' AND status='RELEASED'") == '1' and int(ledger_rows(oid)) > int(rows), (rows, ledger_rows(oid)))
    check('money state RELEASED', car_money(f, oid, item) == 'RELEASED', car_money(f, oid, item))
    cr.money(f.tok['admin'], oid, 'the late release')


def main():
    f = cr.Fixture()
    part_legacy(f)
    if '--reminder' in sys.argv:
        part_reminder(f)
    if '--payment-down' in sys.argv:
        part_payment_down(f)
    ok, line = money_check.orders(f.tok['admin'], co.order_ids)
    check('money rule over every order of this run', ok, line)


if __name__ == '__main__':
    try:
        main()
    finally:
        cr.cleanup()
    failed = [n for n, ok in co.results if not ok]
    print(f"\nRESULT: {len(co.results) - len(failed)} passed, {len(failed)} failed")
    sys.exit(1 if failed else 0)
