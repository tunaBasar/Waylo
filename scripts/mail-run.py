#!/usr/bin/env python3
"""Live mail run (CANLI-KONTROL-51, section 10): drives the flows that make customer mails for two accounts, one
Turkish and one English, so every mail can be looked at in Mailpit. Stage "hotel": company-invoice hotel order confirmed,
free cancellation with refund, split invitation and share refund. Own hotel fixture, removed at the end (mails stay).
Credentials are never printed.   python3 scripts/mail-run.py
"""
import base64
import importlib.util
import json
import pathlib
import sys
import time
import uuid
from datetime import date, timedelta

ROOT = pathlib.Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location('tp', ROOT / 'scripts' / 'test-payments.py')
tp = importlib.util.module_from_spec(spec)
spec.loader.exec_module(tp)
req, must, psql, env_value = tp.req, tp.must, tp.psql, tp.env_value
sys.path.insert(0, str(ROOT / 'scripts'))
import split_helper  # noqa: E402

_JPEG = b'\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00\xff\xd9'


def upload_licence(token):
    import urllib.request
    b = '----m' + uuid.uuid4().hex
    fields = {'fullName': 'Posta Test', 'licenceClass': 'B', 'birthDate': '1990-01-15', 'issueDate': '2010-01-15', 'expiryDate': '2045-01-15'}
    parts = [f'--{b}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode() for k, v in fields.items()]
    for side in ('front', 'back'):
        parts.append(f'--{b}\r\nContent-Disposition: form-data; name="{side}"; filename="{side}.jpg"\r\nContent-Type: image/jpeg\r\n\r\n'.encode() + _JPEG + b'\r\n')
    parts.append(f'--{b}--\r\n'.encode())
    r = urllib.request.Request(tp.BASE + '/api/driver-licence', data=b''.join(parts), method='POST',
                               headers={'Authorization': 'Bearer ' + token, 'Content-Type': 'multipart/form-data; boundary=' + b})
    return urllib.request.urlopen(r, timeout=30).status


def licence_mails(token, admin):
    uid = json.loads(base64.urlsafe_b64decode(token.split('.')[1] + '==='))['sub']
    for decision in ('reject', 'approve'):
        upload_licence(token)
        pending = [x for x in must('GET', '/api/admin/driver-licences?status=PENDING', None, admin) if x.get('userId') == uid]
        body = {'reason': 'Fotoğraf okunamıyor, lütfen yeniden yükleyin.'} if decision == 'reject' else None
        must('POST', f"/api/admin/driver-licences/{pending[0]['id']}/{decision}", body, admin)
    req('DELETE', '/api/driver-licence', None, token)

PW = 'Waylo-Test-2026x'
ACCOUNTS = {'tr': 'posta.tr51@persona.walkthrough.dev', 'en': 'posta.en51@persona.walkthrough.dev'}


def vkn(first9):
    s = 0
    for i, c in enumerate(first9):
        t = (int(c) + 9 - i) % 10
        v = (t * 2 ** (9 - i)) % 9
        if t != 0 and v == 0:
            v = 9
        s += v
    return first9 + str((10 - s % 10) % 10)


def login(lang):
    psql('auth_db', f"UPDATE users SET email_verified = true WHERE email = '{ACCOUNTS[lang]}'")
    return must('POST', '/api/auth/login', {'email': ACCOUNTS[lang], 'password': PW})['token']


def main():
    order_ids, hotel_id, org_id = [], None, None
    try:
        admin = must('POST', '/api/auth/login', {'email': env_value('WAYLO_BOOTSTRAP_ADMIN_EMAIL'),
                                                 'password': env_value('WAYLO_BOOTSTRAP_ADMIN_PASSWORD')})['token']
        _, owner = tp.register('mail-owner')
        org_id = must('POST', '/api/organizations', {'name': f'Posta Otel {uuid.uuid4().hex[:4]}', 'businessType': 'HOTEL', 'legalType': 'COMPANY'}, owner)['id']
        hotel_id = must('POST', '/api/hotels', {'name': 'Posta Test Oteli', 'city': 'Antalya', 'country': 'TR',
                                                'address': 'Test only', 'starRating': 4, 'organizationId': org_id}, owner)['id']
        must('POST', f'/api/admin/organizations/{org_id}/approve', token=admin)
        room = must('POST', f'/api/hotels/{hotel_id}/room-types', {'code': 'PT_DBL', 'name': 'Deniz manzaralı çift kişilik', 'maxAdults': 2,
                                                                  'maxChildren': 0, 'maxOccupancy': 2}, owner)
        flex = must('POST', f'/api/hotels/{hotel_id}/rate-plans', {'code': 'PT_FLEX', 'name': 'Esnek', 'mealPlan': 'BREAKFAST',
                                                                  'cancellationPolicy': 'FREE_CANCELLATION', 'freeCancellationDaysBefore': 2}, owner)
        start = date.today() + timedelta(days=40)
        nights = [(start + timedelta(days=i)).isoformat() for i in range(3)]
        must('PUT', f'/api/hotels/{hotel_id}/inventory', {'items': [
            {'roomTypeId': room['id'], 'stayDate': n, 'allotment': 12, 'expectedVersion': None} for n in nights], 'reason': 'mail run'}, owner)
        must('PUT', f'/api/hotels/{hotel_id}/rates', {'items': [
            {'roomTypeId': room['id'], 'ratePlanId': flex['id'], 'stayDate': n, 'occupancy': 2, 'currency': 'TRY', 'amount': 2450.00} for n in nights]}, owner)
        tp.publish_hotel(hotel_id, owner, admin)
        must('POST', '/api/admin/commission-rates', {'vertical': 'HOTEL', 'supplierOrganizationId': org_id, 'rate': 0.1000}, admin)

        def book(cust, company=False, pay=True):
            q = must('POST', '/api/quotes', {'hotelId': hotel_id, 'roomTypeId': room['id'], 'ratePlanId': flex['id'], 'checkIn': nights[0],
                                             'checkOut': (start + timedelta(days=3)).isoformat(), 'rooms': 1, 'adults': 2, 'childrenAges': []}, cust)
            o = must('POST', '/api/orders/hotel', {'quoteId': q['quoteId']}, cust)
            order_ids.append(o['id'])
            if company:
                must('PUT', f"/api/orders/{o['id']}/invoice", {'kind': 'COMPANY', 'title': 'Örnek Turizm Ticaret A.Ş.', 'taxOffice': 'Kadıköy',
                                                                'taxNumber': vkn('123456789'), 'address': 'Moda Cd. 1, Kadıköy, İstanbul',
                                                                'email': 'muhasebe@persona.walkthrough.dev', 'saveForNext': False}, cust)
            if not pay:
                return o['id']
            i = must('POST', f"/api/payments/orders/{o['id']}/intent", None, cust)
            must('POST', f"/api/payments/intents/{i['id']}/confirm", {'paymentToken': 'TEST_OK'}, cust)
            return o['id']

        for lang in [x for x in (sys.argv[1:] or ['tr', 'en']) if x != 'split-only']:
            cust = login(lang)
            a = book(cust, company=True)
            print(lang, 'order confirmed (company invoice):', a)
            b = book(cust)
            must('POST', f'/api/orders/{b}/cancel', None, cust)
            print(lang, 'order cancelled with refund:', b)
            c = must('POST', '/api/me/support-cases', {'orderId': a, 'subject': 'Fatura sorusu', 'message': 'Faturayı başka bir adrese kesebilir misiniz?'}, cust)
            must('POST', f"/api/admin/support-cases/{c['id']}/messages", {'body': 'Merhaba, fatura bilgisini siparişin sayfasından güncelleyebilirsiniz.'}, admin)
            print(lang, 'support answered')
            licence_mails(cust, admin)
            print(lang, 'licence rejected then approved')
            time.sleep(8)
        # split: the owner of one language splits an order with the friend of the other, then the share is paid
        people = {l: (login(l), must('POST', '/api/auth/login', {'email': ACCOUNTS[l], 'password': PW})['userId']) for l in ACCOUNTS}
        split_helper.make_friends(people['tr'][0], people['en'][0], ACCOUNTS['en'])
        for owner_l, friend_l in (('tr', 'en'), ('en', 'tr')):
            oid = book(people[owner_l][0], pay=False)
            ok, view = split_helper.split_and_pay(people[owner_l][0], people[friend_l][0], people[friend_l][1], oid)
            print('split', owner_l, '->', friend_l, 'paid:', ok, '' if ok else str(view)[:400])
            time.sleep(6)
            must('POST', f'/api/orders/{oid}/cancel', None, people[owner_l][0])
            print('split order cancelled (share refunds)')
    finally:
        print('waiting 20 s for the mails, then cleanup of the fixture')
        time.sleep(20)
        tp.cleanup(hotel_id, org_id, order_ids, [])


if __name__ == '__main__':
    sys.exit(main())
