#!/usr/bin/env python3
"""Live acceptance of DECISIONS-3112-CONTRACT.md section 8 (travel agencies, package tours). CANLI-KONTROL-51 rows 8.1 to 8.16.

  8.1/8.2  agency (COMPANY only), TÜRSAB certificate and tax certificate, admin approves, TOUR_MANAGE works
  8.3-8.5  tour draft with two photos, review, return with a reason, publish; public list and detail
  8.6      customer A: adult and 10 year old child, without a guardian refused, with a guardian paid, child price
  8.7      customer B: hotel and tour in one package, one payment; minimum reached -> GUARANTEED
  8.8      the last place for two customers at the same moment: exactly one wins
  8.9      m.10: with sold places days and departure city are locked, the price is not
  8.10     traveller list: paid places only, full identity number
  8.11     the agency scans a ticket on the departure day, then the cancel is refused
  8.12     the agency cancels another departure: split order with points, every payer gets the share back, places back
  8.13     customer cancel 31 days before (full refund) and 29 days before (no refund, deadline text)
  8.14     admin takes back the TÜRSAB approval: list, detail and hold stop at once
  8.15     the agency's balance after the departure scan
  8.16     money rule (collected = refunded + held + released) after every money step and for all orders of the run

Own fixture (agency, hotel company, customers), removed at the end. No tax row is created: the tax comes from the admin
table as it is. A TOUR commission rate is created for the agency only. Exit code 0 only when every check passed.

  python3 scripts/test-tours.py
"""
import base64
import concurrent.futures
import json
import datetime
import importlib.util
import pathlib
import secrets
import subprocess
import sys
import time
import uuid

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import demo_tax  # noqa: E402
import hotel_helper  # noqa: E402
import money_check  # noqa: E402
import org_cleanup  # noqa: E402
import passenger_identity  # noqa: E402
import split_helper  # noqa: E402

_spec = importlib.util.spec_from_file_location('car_base', HERE / 'test-car-order.py')
co = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(co)
call, check, psql, data, err, multipart = co.call, co.check, co.psql, co.data, co.err, co.multipart

PDF = co.PDF
# smallest JPEG the photo check accepts (magic bytes FF D8 FF); generated, no real photo
JPEG = b'\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00\xff\xd9'
TODAY = datetime.date.today()
tour_ids = []
campaigns = []
paid_ids = []


def money(admin, order_id, label):
    ok, line = money_check.order(admin, order_id)
    check(f'money rule after {label}', ok, line)


def upload(token, path, fields, filename, content):
    body, ctype = multipart(fields, filename, content)
    s, b, _ = call('POST', path, token=token, raw=body, headers={'Content-Type': ctype})
    return s, data(b) or {}, b


def adult(first, birth='1985-03-04'):
    return {'firstName': first, 'lastName': 'Test', 'identityType': 'TCKN',
            'identityNumber': passenger_identity.tckn(secrets.randbelow(10**8)), 'birthDate': birth}


def child(first, years=10, guardian=True):
    b = TODAY.replace(year=TODAY.year - years) - datetime.timedelta(days=30)
    c = adult(first, b.isoformat())
    if guardian:
        c.update({'guardianName': 'Veli Test', 'guardianPhone': '+905320000001'})
    return c


def tour_item(dep, travellers, single=0):
    return {'vertical': 'TOUR', 'contactPhone': '+905320000000', 'contactEmail': 'tur@example.test',
            'tour': {'departureId': dep, 'singleRooms': single, 'travellers': travellers}}


def order(token, items):
    s, b, _ = call('POST', '/api/orders/package', {'items': items}, token)
    o = data(b) or {}
    if o.get('id'):
        co.order_ids.append(o['id'])
    return s, b, o


def pay(token, order_id):
    s, b, _ = call('POST', f'/api/payments/orders/{order_id}/intent', None, token)
    i = data(b) or {}
    s, b, _ = call('POST', f"/api/payments/intents/{i.get('id')}/confirm", {'paymentToken': 'TEST_OK'}, token)
    if s == 200:
        paid_ids.append(order_id)
    return s == 200


def jwt_sub(token):
    p = token.split('.')[1]
    return json.loads(base64.urlsafe_b64decode(p + '=' * (-len(p) % 4)))['sub']


def tour_items(o):
    return [i for i in (o.get('items') or []) if i.get('vertical') == 'TOUR']


class Fixture:
    def __init__(self):
        tag = uuid.uuid4().hex[:8]
        self.users = {k: (f'tur-{k}-{tag}@example.test', 'Tw1' + secrets.token_urlsafe(16))
                      for k in ('agency', 'hotel', 'a', 'b', 'c', 'd', 'friend')}
        for e, pw in self.users.values():
            co.register(e, pw)
            psql('auth_db', f"UPDATE users SET email_verified = true WHERE email = '{e}'")
            time.sleep(13)
        self.tok = {k: co.login(e, pw) for k, (e, pw) in self.users.items()}
        self.tok['admin'] = co.login(co.env_value('WAYLO_BOOTSTRAP_ADMIN_EMAIL'), co.env_value('WAYLO_BOOTSTRAP_ADMIN_PASSWORD'))
        self.admin = self.tok['admin']
        self.org = None
        self.P = None


def part_agency(f):
    print('\n=== 8.1 / 8.2 agency application, documents, approval ===')
    s, b, _ = call('POST', '/api/organizations', {'name': 'Tur Test Acente ' + uuid.uuid4().hex[:5],
                                                  'businessType': 'TRAVEL_AGENCY', 'legalType': 'INDIVIDUAL'}, f.tok['agency'])
    check('8.1 an individual cannot be a travel agency (422)', s == 422 and 'Travel agencies must be companies' in str(b), (s, b))
    s, b, _ = call('POST', '/api/organizations', {'name': 'Tur Test Acente ' + uuid.uuid4().hex[:5],
                                                  'businessType': 'TRAVEL_AGENCY', 'legalType': 'COMPANY'}, f.tok['agency'])
    check('8.1 agency created as a company', s in (200, 201) and (data(b) or {}).get('id'), (s, err(b)))
    f.org = (data(b) or {}).get('id')
    if not f.org:
        return False
    co.created_orgs.append(f.org)
    call('POST', f'/api/admin/organizations/{f.org}/approve', token=f.admin)
    f.P = f'/api/partner/organizations/{f.org}'
    far = str(TODAY + datetime.timedelta(days=400))
    docs = {}
    for t, n in (('TURSAB_CERTIFICATE', 'A-' + str(secrets.randbelow(9000) + 1000)),
                 ('TAX_CERTIFICATE', demo_tax.demo_vkn('tur-' + secrets.token_hex(4)))):
        s, d, b = upload(f.tok['agency'], f.P + '/agency-documents', {'type': t, 'documentNumber': n, 'validUntil': far},
                         'belge.pdf', PDF)
        check(f'8.1 {t} uploaded, PENDING', s == 201 and d.get('status') == 'PENDING', (s, err(b)))
        docs[t] = d.get('id')
    # TOUR-TRUST-CONTRACT 1: a policy is checked (insurer, period) and needed to publish
    s, _, b = upload(f.tok['agency'], f.P + '/agency-documents', {'type': 'PACKAGE_TOUR_INSURANCE', 'documentNumber': 'P-1',
                     'validUntil': far}, 'police.pdf', PDF)
    check('D135 a policy without insurer and start date is refused (422 TOUR_INVALID)', s == 422 and 'TOUR_INVALID' in str(b), (s, err(b)))
    s, d, b = upload(f.tok['agency'], f.P + '/agency-documents', {'type': 'PACKAGE_TOUR_INSURANCE', 'documentNumber': 'ORNEK-TEST-1',
                     'insurer': 'ÖRNEK Sigorta A.Ş. (test)', 'validFrom': str(TODAY), 'validUntil': far}, 'police.pdf', PDF)
    check('D135 package tour insurance uploaded, PENDING', s == 201 and d.get('insurer') and d.get('validFrom') == str(TODAY), (s, err(b)))
    docs['PACKAGE_TOUR_INSURANCE'] = d.get('id')
    for t, i in docs.items():
        s, _, _ = call('POST', f'/api/admin/agency-documents/{i}/approve', token=f.admin)
        check(f'8.2 admin approves {t}', s == 200, s)
    f.tursab_doc = docs['TURSAB_CERTIFICATE']
    s, b, _ = call('GET', f.P + '/tours', token=f.tok['agency'])
    check('8.2 agency panel: tour list opens (TOUR_MANAGE)', s == 200, (s, err(b)))
    s, _, _ = call('GET', f.P + '/tours', token=f.tok['a'])
    check('8.2 a stranger gets no tour list', s in (403, 404), s)
    s, b, _ = call('POST', '/api/admin/commission-rates', {'vertical': 'TOUR', 'supplierOrganizationId': f.org, 'rate': 0.10}, f.admin)
    check('TOUR commission rate 10 % for the agency', s in (200, 201), (s, err(b)))
    return True


def tour_body(**over):
    b = {'title': 'Kapadokya turu test', 'summary': 'İki gün Kapadokya, balon ve vadiler', 'description': 'Test turu.',
         'departureCity': 'İstanbul', 'places': ['Göreme', 'Ürgüp'], 'days': 2, 'nights': 1,
         'plan': [{'day': 1, 'title': 'Yola çıkış', 'text': 'Sabah hareket'}, {'day': 2, 'title': 'Vadiler', 'text': ''}],
         'included': ['Otel', 'Rehber'], 'excluded': ['Balon'], 'meetingPoint': 'Kadıköy iskele önü', 'languages': 'Türkçe',
         'minAge': None, 'maxAge': None, 'accessibilityNote': None, 'freeCancelDays': 30, 'priceAdult': 5000,
         'priceChild': 3000, 'childMaxAge': 11, 'singleSupplement': 1000}
    b.update(over)
    return b


def departure(f, tour, days_ahead, capacity=4, min_people=None, time_='08:00'):
    s, b, _ = call('POST', f.P + f'/tours/{tour}/departures', {'date': str(TODAY + datetime.timedelta(days=days_ahead)),
                                                              'time': time_, 'capacity': capacity, 'minPeople': min_people},
                   f.tok['agency'])
    return (data(b) or {}).get('id') if s in (200, 201) else None


def part_tour(f):
    print('\n=== 8.3 / 8.4 / 8.5 draft, photos, review, return, publish ===')
    s, b, _ = call('POST', f.P + '/tours', tour_body(freeCancelDays=31), f.tok['agency'])
    check('8.3 free cancellation above 30 days refused (law m.16)', s == 422, (s, err(b)))
    s, b, _ = call('POST', f.P + '/tours', tour_body(), f.tok['agency'])
    t = data(b) or {}
    check('8.3 draft saved, DRAFT, 30 days free cancellation', s == 201 and t.get('status') == 'DRAFT' and t.get('freeCancelDays') == 30,
          (s, err(b)))
    f.tour = t.get('id')
    if not f.tour:
        return False
    tour_ids.append(f.tour)
    photos = []
    for _ in range(2):
        s, d, b = upload(f.tok['agency'], f.P + f'/tours/{f.tour}/photos', {}, 'foto.jpg', JPEG)
        photos.append(d.get('id'))
    check('8.3 two photos uploaded', all(photos), photos)
    s, d, b = upload(f.tok['agency'], f.P + f'/tours/{f.tour}/photos', {}, 'foto.jpg', PDF)
    check('8.3 a PDF is not a photo (magic bytes)', s in (400, 415, 422), s)
    f.dep = departure(f, f.tour, 40, capacity=4, min_people=2)
    f.dep_race = departure(f, f.tour, 45, capacity=1)
    f.dep_cancel = departure(f, f.tour, 50, capacity=6)
    f.dep31 = departure(f, f.tour, 31, capacity=4)
    f.dep29 = departure(f, f.tour, 29, capacity=4)
    f.dep_promo = departure(f, f.tour, 55, capacity=4)
    check('8.3 six departures added', all([f.dep, f.dep_race, f.dep_cancel, f.dep31, f.dep29, f.dep_promo]))
    s, b, _ = call('POST', f.P + f'/tours/{f.tour}/submit', None, f.tok['agency'])
    check('8.4 sent for review', s == 200 and (data(b) or {}).get('status') == 'PENDING_REVIEW', (s, err(b)))
    s, b, _ = call('POST', f'/api/admin/tours/{f.tour}/reject', {'reason': 'Program ikinci gün eksik'}, f.admin)
    check('8.4 admin returns it with a reason', s == 200 and (data(b) or {}).get('status') == 'REJECTED', (s, err(b)))
    t = data(call('GET', f.P + f'/tours/{f.tour}', token=f.tok['agency'])) or {}
    check('8.4 agency sees the reason', t.get('rejectionReason') == 'Program ikinci gün eksik', t.get('rejectionReason'))
    f.plan = [{'day': 1, 'title': 'Yola çıkış', 'text': 'Sabah'}, {'day': 2, 'title': 'Vadiler', 'text': 'Göreme'}]
    s, b, _ = call('PUT', f.P + f'/tours/{f.tour}', tour_body(plan=f.plan), f.tok['agency'])
    check('8.5 fixed', s == 200, (s, err(b)))
    call('POST', f.P + f'/tours/{f.tour}/submit', None, f.tok['agency'])
    s, b, _ = call('POST', f'/api/admin/tours/{f.tour}/publish', None, f.admin)
    check('8.5 publish without an approved photo refused', s == 409 and err(b) == 'PHOTO_NOT_APPROVED', (s, err(b)))
    for p in photos:
        call('POST', f'/api/admin/tours/photos/{p}/approve', None, f.admin)
    s, b, _ = call('POST', f'/api/admin/tours/{f.tour}/publish', None, f.admin)
    check('8.5 published', s == 200 and (data(b) or {}).get('status') == 'PUBLISHED', (s, err(b)))
    pub = data(call('GET', f'/api/tours/{f.tour}')) or {}
    check('8.5 public detail: agency, TÜRSAB number, departures with freeCancelUntil', pub.get('tursabNumber')
          and len(pub.get('departures') or []) == 6 and all(d.get('freeCancelUntil') for d in pub['departures']), pub.get('tursabNumber'))
    lst = data(call('GET', '/api/tours?size=50')) or {}
    check('8.5 tour in the public list', any(c.get('id') == f.tour for c in lst.get('items') or lst.get('content') or []),
          list(lst.keys()))
    return True


def part_min_decision(f):
    """DECISIONS-3112 8.4a: decision day of the minimum = start minus 20 days (Paket Tur Sözleşmeleri Yönetmeliği m.14/1-d)."""
    print('\n=== 8.4a decision day of the minimum ===')
    s, b, _ = call('POST', f.P + f'/tours/{f.tour}/departures', {'date': str(TODAY + datetime.timedelta(days=19)), 'time': '08:00',
                                                                'capacity': 4, 'minPeople': 2}, f.tok['agency'])
    check('8.4a minimum on a departure 19 days ahead refused 422', s == 422, (s, err(b)))
    s, b, _ = call('POST', f.P + f'/tours/{f.tour}/departures', {'date': str(TODAY + datetime.timedelta(days=19)), 'time': '08:00',
                                                                'capacity': 4}, f.tok['agency'])
    check('8.4a the same departure without a minimum accepted', s in (200, 201), (s, err(b)))
    s, b, _ = call('POST', f.P + f'/tours/{f.tour}/departures', {'date': str(TODAY + datetime.timedelta(days=21)), 'time': '08:00',
                                                                'capacity': 4, 'minPeople': 2}, f.tok['agency'])
    dep = data(b) or {}
    want = str(TODAY + datetime.timedelta(days=1))
    check('8.4a minimum 21 days ahead accepted, decisionDate = start - 20', s in (200, 201) and dep.get('decisionDate') == want
          and dep.get('decisionPending') is False, (s, err(b), dep.get('decisionDate')))
    if not dep.get('id'):
        return
    pub = next((d for d in (data(call('GET', f'/api/tours/{f.tour}')) or {}).get('departures') or [] if d.get('id') == dep['id']), {})
    check('8.4a public answer carries decisionDate', pub.get('decisionDate') == want, pub)
    # the day passes without enough participants (moved in the DB, the rule is the same)
    psql('package_booking_db', f"UPDATE tour_departures SET start_date = current_date + 19 WHERE id = '{dep['id']}'")
    pub = [d.get('id') for d in (data(call('GET', f'/api/tours/{f.tour}')) or {}).get('departures') or []]
    check('8.4a after the day: not on the public page', dep['id'] not in pub, pub)
    s, b, o = order(f.tok['a'], [tour_item(dep['id'], [adult('Ayşe')])])
    check('8.4a after the day: booking refused 409 DEPARTURE_NOT_ON_SALE', s == 409 and err(b) == 'DEPARTURE_NOT_ON_SALE', (s, err(b)))
    mine = next((d for d in (data(call('GET', f.P + f'/tours/{f.tour}', token=f.tok['agency'])) or {}).get('departures') or []
                 if d.get('id') == dep['id']), {})
    check('8.4a partner sees decisionPending', mine.get('decisionPending') is True and mine.get('state') == 'OPEN', mine)
    ops = data(call('GET', '/api/admin/tours/departures/min-decisions', token=f.admin)) or []
    row = next((x for x in ops if x.get('departureId') == dep['id']), {})
    check('8.4a operations list shows it overdue', row.get('overdue') is True and row.get('minPeople') == 2, row or len(ops))
    check('8.4a nothing cancelled by itself', psql('package_booking_db', f"SELECT state FROM tour_departures WHERE id='{dep['id']}'") == 'OPEN')
    s, b, _ = call('POST', f.P + f"/tours/{f.tour}/departures/{dep['id']}/go", None, f.tok['agency'])
    check('8.4a "Yine de yap": GUARANTEED, no longer pending', s == 200 and (data(b) or {}).get('state') == 'GUARANTEED'
          and (data(b) or {}).get('decisionPending') is False, (s, err(b)))
    pub = [d.get('id') for d in (data(call('GET', f'/api/tours/{f.tour}')) or {}).get('departures') or []]
    check('8.4a after the decision: on sale again', dep['id'] in pub, pub)


def part_buy(f):
    print('\n=== 8.6 / 8.7 customers buy: child with guardian, package with a hotel, GUARANTEED ===')
    s, b, _ = order(f.tok['a'], [tour_item(f.dep, [adult('Ayse'), child('Can', guardian=False)])])
    check('8.6 child without a guardian refused (GUARDIAN_REQUIRED)', s == 422 and err(b) == 'GUARDIAN_REQUIRED', (s, err(b)))
    s, b, oa = order(f.tok['a'], [tour_item(f.dep, [adult('Ayse'), child('Can')])])
    check('8.6 order with the guardian 201', s == 201, (s, err(b)))
    ti = (tour_items(oa) or [{}])[0]
    check('8.6 child price: 5000 + 3000', abs(float(ti.get('unitAmount') or 0) * (ti.get('quantity') or 1) - 8000) < 0.01
          or abs(float(oa.get('totalAmount') or 0) - 8000) < 0.01, (ti.get('unitAmount'), oa.get('totalAmount')))
    check('8.6 paid', oa.get('id') and pay(f.tok['a'], oa['id']))
    f.order_a = oa.get('id')
    if f.order_a:
        money(f.admin, f.order_a, 'the tour payment')
        o = data(call('GET', f'/api/orders/{f.order_a}', token=f.tok['a'])) or {}
        it = (tour_items(o) or [{}])[0]
        check('8.6 order item: agency, TÜRSAB, meeting point, travellers with birth date', it.get('agencyName') and it.get('tursabNumber')
              and it.get('tourMeetingPoint') == 'Kadıköy iskele önü' and len(it.get('tourTravellers') or []) == 2
              and all(p.get('birthDate') for p in it.get('tourTravellers') or []), it)
        check('8.6 cancellation rule FREE_UNTIL with freeCancellationUntil', it.get('cancellationPolicy') == 'FREE_UNTIL'
              and it.get('freeCancellationUntil'), (it.get('cancellationPolicy'), it.get('freeCancellationUntil')))
        v = data(call('GET', f'/api/orders/{f.order_a}/vouchers', token=f.tok['a'])) or []
        check('8.6 one QR voucher for the tour item', len(v) == 1, v)
    state = psql('package_booking_db', f"SELECT state FROM tour_departures WHERE id='{f.dep}'")
    check('8.7 minimum 2 reached by 2 paid places: GUARANTEED', state == 'GUARANTEED', state)

    nights = hotel_helper.nights_from(40, 2)
    f.hotel_org = hotel_helper.make_org(co, f.admin, f.tok['hotel'], 'Tur otel')
    co.created_orgs.append(f.hotel_org)
    h = hotel_helper.make_hotel(co, f.admin, f.tok['hotel'], f.hotel_org, nights, label='T')
    q = hotel_helper.quote(co, f.tok['b'], h, nights[0], hotel_helper.next_day(nights[-1]))
    s, b, ob = order(f.tok['b'], [{'vertical': 'HOTEL', 'quoteId': q.get('quoteId')}, tour_item(f.dep, [adult('Burak')])])
    check('8.7 package hotel + tour 201, two items', s == 201 and len(ob.get('items') or []) == 2, (s, err(b)))
    check('8.7 one payment', ob.get('id') and pay(f.tok['b'], ob['id']))
    f.order_b = ob.get('id')
    if f.order_b:
        money(f.admin, f.order_b, 'the package payment')
        v = data(call('GET', f'/api/orders/{f.order_b}/vouchers', token=f.tok['b'])) or []
        check('8.7 two QR vouchers (hotel and tour)', len(v) == 2, len(v))


def part_race(f):
    print('\n=== 8.8 the last place, two customers at the same moment ===')
    start = time.time() + 1.0

    def buy(who):
        time.sleep(max(0, start - time.time()))
        s, b, o = order(f.tok[who], [tour_item(f.dep_race, [adult(who.upper() + 'x')])])
        return s, err(b)

    with concurrent.futures.ThreadPoolExecutor(2) as pool:
        res = list(pool.map(buy, ['c', 'd']))
    wins = [r for r in res if r[0] == 201]
    lost = [r for r in res if r[0] != 201]
    check('8.8 exactly one gets the last place', len(wins) == 1, res)
    check('8.8 the other sees TOUR_SOLD_OUT', lost and lost[0] == (409, 'TOUR_SOLD_OUT'), lost)
    taken = psql('package_booking_db', f"SELECT taken || '/' || capacity FROM tour_departures WHERE id='{f.dep_race}'")
    check('8.8 capacity never passed', taken == '1/1', taken)


def part_m10(f):
    print('\n=== 8.9 essential change with sold places (m.10) ===')
    call('POST', f.P + f'/tours/{f.tour}/withdraw', None, f.tok['agency'])
    s, b, _ = call('PUT', f.P + f'/tours/{f.tour}', tour_body(plan=f.plan, days=3, nights=2), f.tok['agency'])
    check('8.9 days cannot change with sold places (TOUR_ESSENTIALS_LOCKED)', s == 409 and err(b) == 'TOUR_ESSENTIALS_LOCKED', (s, err(b)))
    s, b, _ = call('PUT', f.P + f'/tours/{f.tour}', tour_body(plan=f.plan, departureCity='Ankara'), f.tok['agency'])
    check('8.9 departure city locked too', s == 409 and err(b) == 'TOUR_ESSENTIALS_LOCKED', (s, err(b)))
    s, b, _ = call('PUT', f.P + f'/tours/{f.tour}', tour_body(plan=f.plan, meetingPoint='Taksim'), f.tok['agency'])
    check('8.9 meeting point locked too', s == 409 and err(b) == 'TOUR_ESSENTIALS_LOCKED', (s, err(b)))
    s, b, _ = call('PUT', f.P + f'/tours/{f.tour}', tour_body(plan=f.plan, priceAdult=5200, description='Yeni açıklama'), f.tok['agency'])
    check('8.9 price and description can change', s == 200, (s, err(b)))
    s, b, _ = call('PUT', f.P + f'/tours/{f.tour}/departures/{f.dep}', {'date': str(TODAY + datetime.timedelta(days=41))},
                   f.tok['agency'])
    check('8.9 the date of a sold departure cannot change', s == 409, (s, err(b)))
    call('POST', f.P + f'/tours/{f.tour}/submit', None, f.tok['agency'])
    s, _, _ = call('POST', f'/api/admin/tours/{f.tour}/publish', None, f.admin)
    check('8.9 published again', s == 200, s)


def part_manifest(f):
    print('\n=== 8.10 traveller list ===')
    rows = data(call('GET', f.P + f'/tours/{f.tour}/departures/{f.dep}/travellers', token=f.tok['agency'])) or []
    check('8.10 three paid travellers (A: 2, B: 1)', len(rows) == 3, len(rows))
    check('8.10 full identity number and birth date for the insurance', rows and all(r.get('identityNumber') and len(r['identityNumber']) == 11
                                                                                      and r.get('birthDate') for r in rows), rows[:1])
    kid = next((r for r in rows if (r.get('age') or 99) < 18), {})
    check('8.10 the child has its guardian', bool(kid.get('guardian')), kid)


def scan(f, order_id, token):
    v = (data(call('GET', f'/api/orders/{order_id}/vouchers', token=token)) or [])
    v = next((x for x in v if x.get('vertical') in (None, 'TOUR')), v[0] if v else {})
    vid = v.get('voucherId')
    code = (v.get('payload') or '').split(':')[-1]
    psql('package_booking_db', f"UPDATE vouchers SET valid_from = now() - interval '1 hour', valid_until = now() + interval '1 hour' "
                               f"WHERE id='{vid}'")
    # D140: the guide types the customer's short code (same redeem); fall back to the QR when the code is missing
    return call('POST', f.P + '/vouchers/redeem', {'payload': v.get('shortCode') or f'WAYLO1:{vid}:{code}'}, f.tok['agency'])


def part_scan(f):
    print('\n=== 8.11 scanned ticket, then the cancel is refused ===')
    tour_voucher = None
    for x in data(call('GET', f'/api/orders/{f.order_a}/vouchers', token=f.tok['a'])) or []:
        tour_voucher = x
    s, b, _ = scan(f, f.order_a, f.tok['a'])
    check('8.11 D140 the voucher has its 8-sign short code', len((tour_voucher or {}).get('shortCode') or '') == 8, tour_voucher)
    check('8.11 agency types the short code, money released', s == 200, (s, err(b)))
    money(f.admin, f.order_a, 'the scan')
    s, b, _ = call('POST', f.P + f'/tours/{f.tour}/departures/{f.dep}/cancel', {'reason': 'Rehber hastalandı'}, f.tok['agency'])
    check('8.11 cancel refused: TOUR_VOUCHER_SCANNED with the sentence', s == 409 and err(b) == 'TOUR_VOUCHER_SCANNED'
          and "okutulmuş bilet var" in str(b), (s, err(b)))
    return tour_voucher


def part_cancel(f):
    print('\n=== 8.12 the agency cancels a departure: split order with points, full refund, places back ===')
    s, b, oc = order(f.tok['c'], [tour_item(f.dep_cancel, [adult('Cem'), adult('Cansu')])])
    check('8.12 order for two 201', s == 201, (s, err(b)))
    if not oc.get('id'):
        return
    split_helper.make_friends(f.tok['c'], f.tok['friend'], f.users['friend'][0])
    ok, view = split_helper.split_and_pay(f.tok['c'], f.tok['friend'], jwt_sub(f.tok['friend']), oc['id'])
    if ok:
        paid_ids.append(oc['id'])
    check('8.12 split between two payers, both paid', ok, view)
    money(f.admin, oc['id'], 'the split payment')
    before = psql('package_booking_db', f"SELECT taken FROM tour_departures WHERE id='{f.dep_cancel}'")
    s, b, _ = call('POST', f.P + f'/tours/{f.tour}/departures/{f.dep_cancel}/cancel', {'reason': 'Yetersiz katılım'}, f.tok['agency'])
    r = data(b) or {}
    check('8.12 cancel answered, one hold refunded, none running', s == 200 and r.get('refundedHolds') == 1 and r.get('refundsRunning') == 0,
          (s, r))
    o = data(call('GET', f"/api/orders/{oc['id']}", token=f.tok['c'])) or {}
    it = (tour_items(o) or [{}])[0]
    check('8.12 tour item REFUND, full amount', it.get('cancelOutcome') == 'REFUND'
          and abs(float(it.get('refundAmount') or 0) - float(it.get('netAmount') or it.get('subtotal') or 0)) < 0.01, it)
    after = psql('package_booking_db', f"SELECT taken FROM tour_departures WHERE id='{f.dep_cancel}'")
    check('8.12 places back', before == '2' and after == '0', (before, after))
    money(f.admin, oc['id'], 'the agency cancel')
    payers = psql('payment_db', f"SELECT count(DISTINCT payer_user_id) FROM refunds WHERE order_id='{oc['id']}'")
    check('8.12 each of the two payers is refunded', payers in ('2', ''), payers)


def part_promo_points(f):
    print('\n=== 8.12b promo code and points on a tour, then the agency cancels ===')
    now = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=3))).replace(tzinfo=None)
    iso = lambda d: d.strftime('%Y-%m-%dT%H:%M:%S')
    code = 'TUR' + secrets.token_hex(3).upper()
    s, b, _ = call('POST', '/api/admin/campaigns', {'name': 'test-tours ' + code, 'vertical': 'TUR', 'scopeOrgId': f.org,
                                                    'discountType': 'PERCENTAGE', 'discountValue': 10,
                                                    'startAt': iso(now - datetime.timedelta(hours=1)),
                                                    'endAt': iso(now + datetime.timedelta(days=2)), 'fundedBy': 'PLATFORM',
                                                    'description': 'test-tours'}, f.admin)
    cid = (data(b) or (b if isinstance(b, dict) else {}) or {}).get('id')
    if cid:
        campaigns.append(cid)
    s2, b2, _ = call('POST', '/api/admin/promo-codes', {'campaignId': cid, 'codes': [
        {'code': code, 'validFrom': iso(now - datetime.timedelta(hours=1)), 'validUntil': iso(now + datetime.timedelta(days=2))}]},
        f.admin)
    check('8.12b TUR campaign and code created', s in (200, 201) and s2 in (200, 201), (s, err(b), s2, err(b2)))
    who = f.tok['friend']
    uid = jwt_sub(who)
    call('POST', f'/api/customers/{uid}/loyalty/adjustments', {'points': 2000, 'reason': 'test-tours', 'requestKey': f'tur-{uid}'}, f.admin)
    pts0 = (data(call('GET', '/api/customers/me/loyalty', token=who)) or {}).get('points', 0)
    s, b, _ = call('POST', '/api/orders/package', {'items': [tour_item(f.dep_promo, [adult('Fatma')])], 'promoCode': code,
                                                   'loyaltyPoints': 1000}, who)
    o = data(b) or {}
    if o.get('id'):
        co.order_ids.append(o['id'])
    it = (tour_items(o) or [{}])[0]
    price = 5200.0
    check('8.12b order: 10 % promo (PLATFORM) and 1000 points (10 TL) off the price', s == 201
          and abs(float(o.get('totalAmount') or 0) - (price * 0.9 - 10)) < 0.01 and it.get('loyaltyPoints') == 1000,
          (s, err(b), o.get('totalAmount'), it.get('loyaltyPoints')))
    if not o.get('id') or not pay(who, o['id']):
        check('8.12b paid', False)
        return
    money(f.admin, o['id'], 'the promo and points payment')
    paid = float(o['totalAmount'])
    s, b, _ = call('POST', f.P + f'/tours/{f.tour}/departures/{f.dep_promo}/cancel', {'reason': 'Rehber bulunamadı'}, f.tok['agency'])
    check('8.12b agency cancel answered', s == 200 and (data(b) or {}).get('refundedHolds') == 1, (s, err(b)))
    o2 = data(call('GET', f"/api/orders/{o['id']}", token=who)) or {}
    it2 = (tour_items(o2) or [{}])[0]
    check('8.12b everything paid comes back', it2.get('cancelOutcome') == 'REFUND' and abs(float(it2.get('refundAmount') or 0) - paid) < 0.01,
          (it2.get('cancelOutcome'), it2.get('refundAmount'), paid))
    me = data(call('GET', '/api/customers/me/loyalty', token=who)) or {}
    check('8.12b the 1000 points are back', me.get('points') == pts0 and me.get('heldPoints') == 0, (pts0, me))
    money(f.admin, o['id'], 'the agency cancel of the promo order')


def part_customer_cancel(f):
    print('\n=== 8.13 customer cancel 31 and 29 days before ===')
    for dep, days, free in ((f.dep31, 31, True), (f.dep29, 29, False)):
        s, b, o = order(f.tok['d'], [tour_item(dep, [adult('Deniz')])])
        if not o.get('id') or not pay(f.tok['d'], o['id']):
            check(f'8.13 order {days} days before paid', False, (s, err(b)))
            continue
        it = (tour_items(o) or [{}])[0]
        q = data(call('GET', f"/api/orders/{o['id']}/items/{it['id']}/cancel-quote", token=f.tok['d'])) or {}
        paid = float(data(call('GET', f"/api/orders/{o['id']}", token=f.tok['d']))['totalAmount'])
        if free:
            check('8.13 31 days before: full refund', abs(float(q.get('refundTry') or 0) - paid) < 0.01, (q.get('refundTry'), paid))
        else:
            check('8.13 29 days before: no refund', float(q.get('refundTry') or 0) == 0, q.get('refundTry'))
        s, b, _ = call('POST', f"/api/orders/{o['id']}/items/{it['id']}/cancel", {}, f.tok['d'])
        check(f'8.13 cancel {days} days before done', s == 200, (s, err(b)))
        money(f.admin, o['id'], f'the customer cancel {days} days before')


def part_revoke(f):
    print('\n=== 8.14 TÜRSAB approval taken back ===')
    s, b, _ = call('POST', f'/api/admin/agency-documents/{f.tursab_doc}/reject', {'reason': 'TÜRSAB lisansı iptal edildi'}, f.admin)
    check('8.14 admin takes back the approved certificate', s == 200 and (data(b) or {}).get('status') == 'REJECTED', (s, err(b)))
    s, _, _ = call('GET', f'/api/tours/{f.tour}')
    check('8.14 detail 404 at once', s == 404, s)
    lst = data(call('GET', '/api/tours?size=50')) or {}
    check('8.14 gone from the list', not any(c.get('id') == f.tour for c in lst.get('items') or lst.get('content') or []))
    s, b, _ = order(f.tok['d'], [tour_item(f.dep31, [adult('Deniz')])])
    check('8.14 hold refused (DEPARTURE_NOT_ON_SALE)', s == 409 and err(b) == 'DEPARTURE_NOT_ON_SALE', (s, err(b)))


def part_payout(f):
    print('\n=== 8.15 agency balance after the scan ===')
    s, b, _ = call('GET', f.P + '/payouts/balance', token=f.tok['agency'])
    d = data(b) or {}
    check('8.15 balance readable', s == 200, (s, err(b)))
    try_bal = next((x for x in d.get('balances') or [] if x.get('currency') == 'TRY'), {})
    rows = psql('payment_db', f"SELECT order_id||'|'||status||'|'||gross_amount||'|'||coalesce(charged_amount,0)||'|'||commission_amount||'|'"
                              f"||coalesce(withholding_tax_amount,0)||'|'||supplier_amount FROM escrow_items "
                              f"WHERE supplier_organization_id='{f.org}' AND status='RELEASED' ORDER BY order_id").split()
    total = 0.0
    print('   released escrow rows (order|status|gross|charged|commission|withholding|supplier):')
    for row in rows:
        print('    ', row)
        total += float(row.split('|')[-1])
    check('8.15 payable = sum of the released supplier amounts (after commission and withholding)',
          abs(float(try_bal.get('payable') or 0) - total) < 0.01, (try_bal, total))
    print('   balance:', try_bal)


def cleanup():
    if tour_ids:
        t = ','.join("'" + x + "'" for x in tour_ids)
        keys = psql('package_booking_db', f"SELECT storage_key FROM tour_photos WHERE tour_id IN ({t}) UNION ALL "
                                          f"SELECT storage_key FROM agency_documents WHERE organization_id IN "
                                          f"(SELECT organization_id FROM tours WHERE id IN ({t}))").split()
        for k in keys:
            if k and all(c in '0123456789abcdef-/' for c in k) and '..' not in k:
                subprocess.run(['docker', 'exec', 'waylo-package-booking-service', 'rm', '-f', '/data/tour-files/' + k],
                               capture_output=True)
        psql('package_booking_db', f'DELETE FROM tour_holds WHERE tour_id IN ({t})')
        psql('package_booking_db', f'DELETE FROM tour_photos WHERE tour_id IN ({t})')
        psql('package_booking_db', f'DELETE FROM tour_departures WHERE tour_id IN ({t})')
        psql('package_booking_db', f"DELETE FROM agency_documents WHERE organization_id IN (SELECT organization_id FROM tours WHERE id IN ({t}))")
        psql('package_booking_db', f'DELETE FROM tours WHERE id IN ({t})')
    for cid in campaigns:
        psql('pricing_db', f"DELETE FROM promo_codes WHERE campaign_id='{cid}'")
        psql('pricing_db', f"DELETE FROM campaigns WHERE id='{cid}'")
    orgs = list(co.created_orgs)
    co.created_orgs.clear()
    co.cleanup()
    org_cleanup.delete_org_rows(orgs)


def main():
    f = Fixture()
    try:
        if part_agency(f) and part_tour(f):
            part_min_decision(f)
            part_buy(f)
            part_race(f)
            part_m10(f)
            part_manifest(f)
            part_scan(f)
            part_cancel(f)
            part_promo_points(f)
            part_customer_cancel(f)
            part_payout(f)
            part_revoke(f)
        print('\n=== 8.16 money rule for every order of the run ===')
        ok, lines = money_check.orders(f.admin, sorted(set(paid_ids)))
        check('8.16 every order balanced', ok, lines)
    finally:
        cleanup()
    failed = [n for n, ok in co.results if not ok]
    print(f'\n{len(co.results) - len(failed)}/{len(co.results)} passed')
    sys.exit(1 if failed else 0)


if __name__ == '__main__':
    main()
