#!/usr/bin/env python3
"""Live acceptance for "Tarihi değiştir" (CHANGE-DATE-CONTRACT.md, D138), through the gateway.

Own fixture: approved org + hotel with a free-cancellation rate plan, customers registered as @walkthrough.dev. Cases:
A change inside the free time (link, pay, page closed between the steps, step 2, idempotent), B a cost appeared between the
steps (409 with the new amount, then the confirmed amount), C a split order is refused, D another customer's order is 404,
E the new order runs out and the old item stays untouched, F (D138) the special request and guest names go to the
new pending order and the cancelled old item waits for no answer. Cleans up everything it created.
"""
import importlib.util
import json
import pathlib
import re
import secrets
import sys
import time
import uuid
from datetime import date, timedelta
from decimal import Decimal

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'scripts'))
spec = importlib.util.spec_from_file_location('tp', ROOT / 'scripts' / 'test-payments.py')
tp = importlib.util.module_from_spec(spec)
spec.loader.exec_module(tp)
must, psql, env_value = tp.must, tp.psql, tp.env_value


def req(method, path, body=None, token=None):
    """tp.req with the ApiResponse envelope taken off: (status, data or the error body)."""
    s, d = tp.req(method, path, body, token)
    return s, (d.get('data') if isinstance(d, dict) and 'data' in d and d.get('success') is not False else d)
import hotel_helper  # noqa: E402
import split_helper  # noqa: E402
P = F = 0


def ok(cond, label):
    global P, F
    if cond:
        P += 1
        print('PASS:', label)
    else:
        F += 1
        print('FAIL:', label)


def register(prefix):
    """A fresh customer on the walkthrough domain (the persona accounts' domain), verified, logged in."""
    email = f'{prefix}-{uuid.uuid4().hex[:10]}@walkthrough.dev'
    pw = 'Dc1' + secrets.token_urlsafe(16)
    must('POST', '/api/auth/register', {'firstName': 'Tarih', 'lastName': 'Deneme', 'email': email, 'password': pw})
    psql('auth_db', f"UPDATE users SET email_verified = true WHERE email = '{email}'")
    time.sleep(13)  # gateway register limit 5/min
    r = must('POST', '/api/auth/login', {'email': email, 'password': pw})
    return email, pw, r['token'], r.get('userId')


def main():
    emails, order_ids, hotel_id, org_id = [], [], None, None
    tp.other_orgs = []
    try:
        admin = must('POST', '/api/auth/login', {'email': env_value('WAYLO_BOOTSTRAP_ADMIN_EMAIL'),
                                                 'password': env_value('WAYLO_BOOTSTRAP_ADMIN_PASSWORD')})['token']
        e, _, owner, _ = register('dc-owner'); emails.append(e)
        e, cust_pw, cust, _ = register('dc-cust'); emails.append(e)
        cust_email = e
        e, _, other, _ = register('dc-other'); emails.append(e)
        e, _, friend, friend_id = register('dc-friend'); emails.append(e)
        friend_email = e
        org_id = must('POST', '/api/organizations', {'name': f'dc-test-{uuid.uuid4().hex[:6]}', 'businessType': 'HOTEL', 'legalType': 'COMPANY'}, owner)['id']
        hotel_id = must('POST', '/api/hotels', {'name': 'Tarih değişikliği test oteli', 'city': f'DC{uuid.uuid4().hex[:6]}', 'country': 'TR',
                                                'address': 'Test only', 'starRating': 3, 'organizationId': org_id,
                                                'description': 'Tarih değişikliği testi için otel, yalnız test.'}, owner)['id']
        must('POST', f'/api/admin/organizations/{org_id}/approve', token=admin)
        room = must('POST', f'/api/hotels/{hotel_id}/room-types', {'code': 'DC_DBL', 'name': 'DC double', 'maxAdults': 2,
                                                                  'maxChildren': 0, 'maxOccupancy': 2}, owner)
        flex = must('POST', f'/api/hotels/{hotel_id}/rate-plans', {'code': 'DC_FLEX', 'name': 'DC flex', 'mealPlan': 'BREAKFAST',
                                                                  'cancellationPolicy': 'FREE_CANCELLATION', 'freeCancellationDaysBefore': 2}, owner)
        base = date.today() + timedelta(days=40)
        nights = [(base + timedelta(days=i)).isoformat() for i in range(0, 20)]
        must('PUT', f'/api/hotels/{hotel_id}/inventory', {'items': [
            {'roomTypeId': room['id'], 'stayDate': n, 'allotment': 20, 'expectedVersion': None} for n in nights],
            'reason': 'date change acceptance fixture'}, owner)
        must('PUT', f'/api/hotels/{hotel_id}/rates', {'items': [
            {'roomTypeId': room['id'], 'ratePlanId': flex['id'], 'stayDate': n, 'occupancy': 2, 'currency': 'TRY', 'amount': 1000.00}
            for n in nights]}, owner)
        tp.hotel_documents.ensure_hotel_documents(tp.BASE, tp.hotel_documents.bearer(owner), tp.hotel_documents.bearer(admin), None, hotel_id)
        # D137: a publication request needs a description (set above) and 3 photos
        hotel_helper.add_publication_photos(tp.BASE, tp.hotel_documents.bearer(owner), hotel_id)
        sub = must('POST', f'/api/hotels/{hotel_id}/publication-requests', {}, owner)
        must('POST', f'/api/admin/hotel-publications/{sub["id"]}/decisions',
             {'decision': 'APPROVE_AND_PUBLISH', 'expectedVersion': sub.get('version', 0)}, admin)
        must('POST', '/api/admin/commission-rates', {'vertical': 'HOTEL', 'supplierOrganizationId': org_id, 'rate': 0.1000}, admin)

        def order(day, token=cust, pay=True):
            ci = (base + timedelta(days=day)).isoformat()
            co = (base + timedelta(days=day + 2)).isoformat()
            q = must('POST', '/api/quotes', {'hotelId': hotel_id, 'roomTypeId': room['id'], 'ratePlanId': flex['id'], 'checkIn': ci,
                                             'checkOut': co, 'rooms': 1, 'adults': 2, 'childrenAges': []}, token)
            o = must('POST', '/api/orders/hotel', {'quoteId': q['quoteId']}, token)
            order_ids.append(o['id'])
            if pay:
                pay_order(o['id'], token)
            return o['id']

        def pay_order(oid, token=cust):
            i = must('POST', f"/api/payments/orders/{oid}/intent", None, token)
            must('POST', f"/api/payments/intents/{i['id']}/confirm", {'paymentToken': 'TEST_OK'}, token)

        def item_of(oid, token=cust):
            return must('GET', f'/api/orders/{oid}', None, token)['items'][0]

        def options(oid, iid, token=cust):
            return must('GET', f'/api/orders/{oid}/items/{iid}/date-change', None, token)

        def link(oid, iid, new_id, token=cust):
            return req('POST', f'/api/orders/{oid}/items/{iid}/date-change', {'newOrderId': new_id}, token)

        # --- A: inside the free time, page closed between the steps ---
        a = order(0)
        ia = item_of(a)
        oa = options(a, ia['id'])
        ok(oa['eligible'] and oa['outcome'] == 'REFUND' and Decimal(str(oa['refund'])) == Decimal(str(oa['charged'])), f"A: old item can change, full refund ({oa['outcome']}, {oa['refund']})")
        a2 = order(7, pay=False)
        s, d = link(a, ia['id'], a2)
        ok(s == 200 and d['status'] == 'STARTED' and not d['newOrderPaid'], f'A: new order linked, STARTED ({s})')
        change_a = d['id']
        s, d = req('POST', f'/api/orders/date-changes/{change_a}/complete', {'seenRefund': oa['refund']}, cust)
        ok(s == 409 and 'DATE_CHANGE_NOT_PAID' in json.dumps(d), f'A: step 2 before paying the new one refused ({s})')
        ok(item_of(a)['cancelOutcome'] is None, 'A: old item untouched before step 2')
        pay_order(a2)
        # page closed: a new session finds the open change with the paid new order
        cust = must('POST', '/api/auth/login', {'email': cust_email, 'password': cust_pw})['token']
        opened = [c for c in must('GET', '/api/orders/date-changes', None, cust) if c['id'] == change_a]
        ok(len(opened) == 1 and opened[0]['newOrderPaid'], 'A: after closing the page the open change is back, new order paid')
        fresh = options(a, ia['id'])
        s, d = req('POST', f'/api/orders/date-changes/{change_a}/complete', {'seenRefund': fresh['refund']}, cust)
        ok(s == 200 and d['status'] == 'DONE', f'A: step 2 cancels the old booking ({s})')
        ia = item_of(a)
        ok(ia['cancelOutcome'] == 'REFUND' and Decimal(str(ia['refundAmount'])) == Decimal(str(oa['refund'])),
           f"A: refund as shown before ({ia['refundAmount']} = {oa['refund']})")
        ok(must('GET', f'/api/orders/{a2}', None, cust)['status'] == 'CONFIRMED', 'A: new order stays confirmed')
        s, d = req('POST', f'/api/orders/date-changes/{change_a}/complete', {'seenRefund': oa['refund']}, cust)
        ok(s == 200 and d['status'] == 'DONE', f'A: second press is idempotent ({s})')

        # --- B: a cost appeared between the steps ---
        b = order(2)
        ib = item_of(b)
        ob = options(b, ib['id'])
        b2 = order(9, pay=False)
        s, d = link(b, ib['id'], b2)
        change_b = d['id'] if s == 200 else None
        ok(s == 200, f'B: linked ({s})')
        pay_order(b2)
        psql('package_booking_db', f"UPDATE order_items SET cancellation_policy = 'NON_REFUNDABLE' WHERE id = '{ib['id']}'")
        cost = options(b, ib['id'])
        ok(not cost['eligible'] and cost['reason'] == 'COST', f"B: now the cancel costs ({cost['reason']}, refund {cost['refund']})")
        s, d = req('POST', f'/api/orders/date-changes/{change_b}/complete', {'seenRefund': ob['refund']}, cust)
        new_amount = Decimal(str(cost['refund'] or 0))
        said = re.search(r'İade tutarı: ([0-9.]+) TL', json.dumps(d, ensure_ascii=False))
        ok(s == 409 and 'DATE_CHANGE_COST_CHANGED' in json.dumps(d) and said is not None and Decimal(said.group(1)) == new_amount,
           f'B: 409 with the new amount {new_amount} ({s}, {said.group(1) if said else None})')
        ok(item_of(b)['cancelOutcome'] is None, 'B: nothing cancelled on the 409')
        s, d = req('POST', f'/api/orders/date-changes/{change_b}/complete', {'seenRefund': cost['refund']}, cust)
        ok(s == 200 and d['status'] == 'DONE', f'B: cancelled with the amount the customer saw ({s})')
        ib = item_of(b)
        ok(Decimal(str(ib['refundAmount'] or 0)) == Decimal(str(cost['refund'] or 0)), f"B: refund = the confirmed amount ({ib['refundAmount']})")

        # --- C: split order refused ---
        c = order(4, pay=False)
        split_helper.make_friends(cust, friend, friend_email)
        paid, _view = split_helper.split_and_pay(cust, friend, friend_id, c)
        ok(paid, 'C: split order paid by both')
        ic = item_of(c)
        oc = options(c, ic['id'])
        ok(not oc['eligible'] and oc['reason'] == 'SPLIT', f"C: split order cannot change ({oc['reason']})")
        c2 = order(11, pay=False)
        s, d = link(c, ic['id'], c2)
        ok(s == 409 and 'DATE_CHANGE_NOT_AVAILABLE' in json.dumps(d), f'C: link on a split order refused ({s})')

        # --- D: another customer's order ---
        d1 = order(6)
        i1 = item_of(d1)
        ok(req('GET', f'/api/orders/{d1}/items/{i1["id"]}/date-change', None, other)[0] == 404, 'D: stranger gets 404 on the options')
        other_new = order(13, token=other, pay=False)
        ok(link(d1, i1['id'], other_new, other)[0] == 404, 'D: stranger gets 404 on the link')
        ok(link(d1, i1['id'], other_new, cust)[0] in (404, 409), "D: another customer's order cannot be the new one")
        if change_a:
            ok(req('POST', f'/api/orders/date-changes/{change_a}/complete', {}, other)[0] == 404, "D: stranger gets 404 on someone's change")

        # --- E: the new order runs out, the old item stays untouched ---
        e1 = order(8)
        ie = item_of(e1)
        e2 = order(15, pay=False)
        s, d = link(e1, ie['id'], e2)
        change_e = d['id'] if s == 200 else None
        ok(s == 200, f'E: linked ({s})')
        psql('package_booking_db', f"UPDATE orders SET hold_expires_at = now() - interval '1 minute' WHERE id = '{e2}'")
        deadline = time.time() + 150
        while time.time() < deadline and psql('package_booking_db', f"SELECT status FROM orders WHERE id = '{e2}'") == 'PENDING':
            time.sleep(5)
        ok(psql('package_booking_db', f"SELECT status FROM orders WHERE id = '{e2}'") != 'PENDING', 'E: the new order ran out')
        ok(all(x['id'] != change_e for x in must('GET', '/api/orders/date-changes', None, cust)), 'E: the change is no longer open')
        ok(psql('package_booking_db', f"SELECT status FROM date_changes WHERE id = '{change_e}'") == 'ABANDONED', 'E: change ABANDONED')
        ie2 = item_of(e1)
        ok(ie2['cancelOutcome'] is None and must('GET', f'/api/orders/{e1}', None, cust)['status'] == 'CONFIRMED', 'E: old item untouched')
        ok(psql('payment_db', f"SELECT status FROM escrow_items WHERE order_id = '{e1}'") == 'HELD', 'E: old escrow still held')
        s, d = req('POST', f'/api/orders/date-changes/{change_e}/complete', {}, cust)
        ok(s == 409 and 'DATE_CHANGE_CLOSED' in json.dumps(d), f'E: step 2 on a run-out change refused ({s})')

        # --- F (D138): the special request and a further guest name go to the new order; the cancelled old item waits for nothing ---
        f1 = order(3, pay=False)
        i_f = item_of(f1)
        text = 'Bebek yatağı rica ediyoruz.'
        s, d = req('PUT', f"/api/orders/{f1}/items/{i_f['id']}/special-request", {'text': text, 'guestNames': [['Ayşe Deneme']]}, cust)
        ok(s == 200, f'F: request and guest name written while pending ({s})')
        pay_order(f1)
        of = options(f1, i_f['id'])
        f2 = order(10, pay=False)
        s, d = link(f1, i_f['id'], f2)
        change_f = d['id'] if s == 200 else None
        ok(s == 200, f'F: new order linked ({s})')
        i_f2 = item_of(f2)
        rows = {r['orderItemId']: r for r in must('GET', f'/api/orders/{f2}/special-requests', None, cust)}
        new_row = rows.get(i_f2['id']) or {}
        ok(new_row.get('text') == text, f"F: new pending order carries the request ({new_row.get('text')!r})")
        ok(new_row.get('guestNames') == [['Ayşe Deneme']], f"F: new pending order carries the guest name ({new_row.get('guestNames')})")
        s, d = req('PUT', f"/api/orders/{f2}/items/{i_f2['id']}/special-request", {'text': text + ' Sessiz oda.', 'guestNames': [['Ayşe Deneme']]}, cust)
        ok(s == 200, f'F: the carried request can be changed before paying ({s})')
        pay_order(f2)
        s, d = req('POST', f'/api/orders/date-changes/{change_f}/complete', {'seenRefund': of['refund']}, cust)
        ok(s == 200, f'F: step 2 done, old item cancelled ({s})')
        old_row = next((r for r in must('GET', f'/api/orders/{f1}/special-requests', None, cust) if r['orderItemId'] == i_f['id']), {})
        ok(old_row.get('status') is None, f"F: the cancelled old item shows no waiting state ({old_row.get('status')})")
        open_rows = must('GET', f'/api/partner/organizations/{org_id}/special-requests?status=OPEN', None, owner)
        ids_open = {r['orderItemId'] for r in open_rows}
        ok(i_f['id'] not in ids_open, "F: the cancelled old item is gone from the partner's open list")
        ok(i_f2['id'] in ids_open, "F: the new paid item is in the partner's open list")
    except Exception as exc:  # noqa: BLE001 - a crash is one FAIL, the cleanup below always runs
        ok(False, f'{type(exc).__name__}: {exc}')
    finally:
        ids = ','.join(f"'{i}'" for i in order_ids)
        if ids:
            psql('package_booking_db', f'DELETE FROM date_changes WHERE old_order_id IN ({ids}) OR new_order_id IN ({ids})')
            psql('package_booking_db', f'DELETE FROM order_item_special_requests WHERE order_id IN ({ids})')
        tp.cleanup(hotel_id, org_id, order_ids, emails)
    print(f'{P}/{P + F} PASS')
    return 1 if F else 0


if __name__ == '__main__':
    sys.exit(main())
