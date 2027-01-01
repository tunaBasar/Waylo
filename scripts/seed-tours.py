#!/usr/bin/env python3
"""Seed a demo TRAVEL AGENCY with package tours (DECISIONS-3112-CONTRACT 8), so /turlar has something to show.

One agency with a neutral invented name (TRAVEL_AGENCY, COMPANY), approved, with approved TÜRSAB certificate and tax
certificate (tiny valid PDF), a TOUR commission rate for this agency only, and three published tours with programme,
included and excluded items, licensed Commons photos from scripts/demo-media/hotels (manifest.json, with the credit
"Fotoğraf: author · licence · Wikimedia Commons" like the demo hotels) and departures from February to June 2027:
one departure GUARANTEED, one with only a few places (small capacity).

Uses the public partner and admin APIs only. Idempotent: the agency, documents, tours (by title), photos (a tour with
photos keeps them) and departures (by date and time) that exist are reused, so a second run creates nothing new.
--remove takes everything of the demo agency away again (refuses when it has orders or money rows).

Credentials come from the environment or .env (never printed):
  SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD   (fallback WAYLO_BOOTSTRAP_ADMIN_*)
  SEED_AGENCY_PASSWORD                     (generated into .env when missing; account seed-acente@waylo.test)

  python3 scripts/seed-tours.py [--remove]
"""
import datetime
import json
import os
import pathlib
import secrets
import subprocess
import sys

import sample_pdf
import time
import urllib.error
import urllib.request
import uuid

import demo_tax
import org_cleanup

BASE = os.environ.get('SEED_BASE', 'http://localhost:8080')
ROOT = pathlib.Path(__file__).resolve().parent.parent
MEDIA = ROOT / 'scripts' / 'demo-media' / 'hotels'
PDF = sample_pdf.make_pdf(('Waylo', 'ÖRNEK BELGE', 'Demo isletme belgesi'))  # a real page, the preview shows it

AGENCY = {'name': 'Gezgin Rota Turizm', 'email': 'seed-acente@waylo.test', 'tursab': 'A-9017',
          'first': 'Deniz', 'last': 'Rota'}

# Tours: title -> body, photos (manifest file names), departures (date, time, capacity, min people, state or None).
TOURS = [
    {
        'body': {
            'title': 'Kapadokya: vadiler ve balon sabahı', 'departureCity': 'İstanbul', 'days': 2, 'nights': 1,
            'summary': 'İki günde Göreme, Uçhisar ve Derinkuyu; sabah balonları izleme noktasından.',
            'description': 'Otobüsle İstanbul’dan gece hareket, iki gün Kapadokya. Balon uçuşu isteğe bağlıdır ve fiyata dahil değildir.',
            'places': ['Göreme', 'Uçhisar', 'Ürgüp', 'Derinkuyu'],
            'plan': [{'day': 1, 'title': 'Göreme ve Uçhisar', 'text': 'Sabah Göreme Açık Hava Müzesi, öğleden sonra Uçhisar Kalesi, akşam otel.',
                      'breakfast': False, 'lunch': False, 'dinner': False},
                     {'day': 2, 'title': 'Balonlar ve yeraltı şehri', 'text': 'Gün doğumunda balon izleme, Derinkuyu yeraltı şehri, 15:00 İstanbul’a dönüş.',
                      'breakfast': True, 'lunch': False, 'dinner': False}],
            # TOUR-TRUST-CONTRACT 2: demo buyer facts (invented agency, invented phone numbers)
            'facts': {'hotel': 'Göreme’de 4 yıldızlı otel ya da dengi', 'vehicle': '46 koltuklu klimalı otobüs',
                      'roommateRule': 'SINGLE_SUPPLEMENT', 'tripPhone': '+90 555 000 00 00',
                      'complaintContact': 'Demo acente: +90 555 000 00 01'},
            'included': ['Otobüsle ulaşım', '1 gece otel, kahvaltı', 'Profesyonel rehber', 'Müze giriş ücretleri'],
            'excluded': ['Balon uçuşu', 'Öğle ve akşam yemekleri', 'Kişisel harcamalar'],
            'meetingPoint': 'Kadıköy Rıhtım otobüs durağı', 'languages': 'Türkçe, İngilizce', 'freeCancelDays': 30,
            'priceAdult': 6900, 'priceChild': 4900, 'childMaxAge': 11, 'singleSupplement': 1600,
            'minAge': None, 'maxAge': None, 'accessibilityNote': 'Yeraltı şehrinde dar ve alçak geçitler vardır.',
        },
        'photos': ['cappadocia-goreme-national-park-and-the-rock-sites-world-heritage-list.jpg',
                   'uchisar-hot-air-ballooning-in-cappadocia-52396923062.jpg', 'uchisar-castle-cappadocia-turkey-panoramio.jpg'],
        'departures': [('2027-01-29', '22:00', 40, 15, None), ('2027-02-19', '22:00', 40, 15, 'GUARANTEED'), ('2027-03-19', '22:00', 40, 15, None),
                       ('2027-04-23', '22:00', 40, 15, None), ('2027-05-21', '22:00', 40, 15, None)],
    },
    {
        'body': {
            'title': 'Karadeniz yaylaları: Uzungöl ve Ayder', 'departureCity': 'Trabzon', 'days': 4, 'nights': 3,
            'summary': 'Dört günde Uzungöl, Ayder yaylası ve Sümela çevresi; Trabzon Havalimanı’ndan karşılama.',
            'description': 'Trabzon Havalimanı’nda buluşma. Yayla yollarında yürüyüş için rahat ayakkabı önerilir.',
            'places': ['Uzungöl', 'Ayder', 'Rize', 'Trabzon'],
            'plan': [{'day': 1, 'title': 'Trabzon ve Uzungöl', 'text': '10:00 havalimanında karşılama, Uzungöl, gölde yürüyüş, otel.',
                      'breakfast': False, 'lunch': False, 'dinner': True},
                     {'day': 2, 'title': 'Rize ve çay bahçeleri', 'text': 'Çay bahçeleri, Rize kalesi, akşam Ayder.',
                      'breakfast': True, 'lunch': False, 'dinner': True},
                     {'day': 3, 'title': 'Ayder yaylası', 'text': 'Yayla yürüyüşü, Gelintülü şelalesi, kaplıca isteğe bağlı.',
                      'breakfast': True, 'lunch': False, 'dinner': True},
                     {'day': 4, 'title': 'Dönüş', 'text': 'Kahvaltıdan sonra Trabzon, 15:00 havalimanı.',
                      'breakfast': True, 'lunch': False, 'dinner': False}],
            'facts': {'hotel': 'Uzungöl ve Ayder’de 3 yıldızlı dağ otelleri', 'vehicle': '16 koltuklu minibüs',
                      'roommateRule': 'SHARE_SAME_GENDER', 'tripPhone': '+90 555 000 00 00',
                      'complaintContact': 'Demo acente: +90 555 000 00 01'},
            'included': ['Havalimanı transferleri', '3 gece otel, kahvaltı ve akşam yemeği', 'Rehber', 'Tur boyunca minibüs'],
            'excluded': ['Uçak bileti', 'Kaplıca girişi', 'Öğle yemekleri'],
            'meetingPoint': 'Trabzon Havalimanı dış hatlar çıkışı', 'languages': 'Türkçe', 'freeCancelDays': 30,
            'priceAdult': 14500, 'priceChild': 9900, 'childMaxAge': 11, 'singleSupplement': 3900,
            'minAge': None, 'maxAge': None, 'accessibilityNote': 'Yayla yürüyüşleri engebeli toprak yoldadır.',
        },
        'photos': ['uzungol-trabzon-2014.jpg', 'ayder-plateau-rize-turkey.jpg', 'seyma-ihtiyar-uzungol.jpg'],
        'departures': [('2027-05-13', '10:00', 18, 8, None), ('2027-06-03', '10:00', 18, 8, None),
                       ('2027-06-24', '10:00', 4, 2, None)],
    },
    {
        'body': {
            'title': 'Likya kıyısı: Antalya ve Kaş', 'departureCity': 'Antalya', 'days': 3, 'nights': 2,
            'summary': 'Üç günde Kaleiçi, Kaş ve Kekova kıyısı; deniz ve antik kentler.',
            'description': 'Antalya’dan kıyı yoluyla Kaş’a. Tekne turu havaya bağlıdır, yapılamazsa yerine Patara gezisi yapılır.',
            'places': ['Antalya', 'Kaleiçi', 'Kaş', 'Kekova'],
            'plan': [{'day': 1, 'title': 'Antalya Kaleiçi', 'text': '09:00 buluşma, Kaleiçi yürüyüşü, öğleden sonra Kaş’a hareket.',
                      'breakfast': False, 'lunch': False, 'dinner': False},
                     {'day': 2, 'title': 'Kekova tekne turu', 'text': 'Batık şehir üzerinde tekne turu, Simena köyü.',
                      'breakfast': True, 'lunch': False, 'dinner': False},
                     {'day': 3, 'title': 'Kaş ve dönüş', 'text': 'Kaş antik tiyatro, 17:00 Antalya’ya dönüş.',
                      'breakfast': True, 'lunch': False, 'dinner': False}],
            'facts': {'hotel': 'Kaş’ta 3 yıldızlı butik otel', 'vehicle': '16 koltuklu minibüs',
                      'roommateRule': 'SINGLE_SUPPLEMENT', 'tripPhone': '+90 555 000 00 00',
                      'complaintContact': 'Demo acente: +90 555 000 00 01'},
            'included': ['Minibüsle ulaşım', '2 gece otel, kahvaltı', 'Kekova tekne turu', 'Rehber'],
            'excluded': ['Öğle ve akşam yemekleri', 'Örenyeri giriş ücretleri'],
            'meetingPoint': 'Antalya Cumhuriyet Meydanı, Atatürk Anıtı önü', 'languages': 'Türkçe, İngilizce, Almanca',
            'freeCancelDays': 21, 'priceAdult': 8900, 'priceChild': 5900, 'childMaxAge': 11, 'singleSupplement': 2400,
            'minAge': None, 'maxAge': None, 'accessibilityNote': None,
        },
        'photos': ['akdeniz-the-mediterranean-kas-panoramio-haluk-comertel-1-cropped.jpg', 'antalya-konyaalt-beach-panoramio.jpg',
                   'alanya-antalya-panoramio.jpg'],
        'departures': [('2027-02-05', '09:00', 16, 6, None), ('2027-04-09', '09:00', 16, 6, None), ('2027-05-07', '09:00', 16, 6, None),
                       ('2027-06-11', '09:00', 16, 6, None)],
    },
    {
        'body': {
            'title': 'Ege kıyısı: İzmir ve Çeşme', 'departureCity': 'İzmir', 'days': 3, 'nights': 2,
            'summary': 'Üç günde Kemeraltı, Konak ve Çeşme; Alaçatı sokakları ve Ilıca plajı.',
            'description': 'İzmir Konak’tan minibüsle hareket. Kış aylarında deniz yerine Çeşme kalesi ve Alaçatı yürüyüşü yapılır.',
            'places': ['İzmir', 'Konak', 'Çeşme', 'Alaçatı'],
            'plan': [{'day': 1, 'title': 'İzmir', 'text': '09:00 Saat Kulesi önünde buluşma, Kemeraltı çarşısı, Kordon, akşam otel.',
                      'breakfast': False, 'lunch': True, 'dinner': False},
                     {'day': 2, 'title': 'Çeşme ve Alaçatı', 'text': 'Çeşme kalesi, Alaçatı sokakları, Ilıca sahili.',
                      'breakfast': True, 'lunch': False, 'dinner': True},
                     {'day': 3, 'title': 'Dönüş', 'text': 'Kahvaltıdan sonra Çeşme çarşısı, 16:00 İzmir Konak’a dönüş.',
                      'breakfast': True, 'lunch': False, 'dinner': False}],
            'facts': {'hotel': 'Çeşme’de 4 yıldızlı otel ya da dengi', 'vehicle': '27 koltuklu midibüs',
                      'roommateRule': 'SINGLE_SUPPLEMENT', 'tripPhone': '+90 555 000 00 00',
                      'complaintContact': 'Demo acente: +90 555 000 00 01'},
            'included': ['Midibüsle ulaşım', '2 gece otel, kahvaltı', '1 öğle ve 1 akşam yemeği', 'Rehber'],
            'excluded': ['Müze girişleri', 'Diğer yemekler', 'Kişisel harcamalar'],
            'meetingPoint': 'İzmir Konak, Saat Kulesi önü', 'languages': 'Türkçe, İngilizce', 'freeCancelDays': 30,
            'priceAdult': 7400, 'priceChild': 4900, 'childMaxAge': 11, 'singleSupplement': 1900,
            'minAge': None, 'maxAge': None, 'accessibilityNote': 'Alaçatı sokakları taş döşemelidir.',
        },
        'photos': ['izmir-clock-tower-march-2013.jpg', 'a-photo-from-cesme-turkey.jpg', 'izmir-konak-korfez.jpg'],
        'departures': [('2027-01-22', '09:00', 27, 10, None), ('2027-02-12', '09:00', 27, 10, None),
                       ('2027-03-12', '09:00', 27, 10, None)],
    },
]

# Fields a second run brings into existing demo tours (D135 facts, meals per day); the agency's sales close time stays.
SYNC_KEYS = ('facts', 'plan', 'included', 'excluded')


def needs_sync(t, body):
    have = t.get('facts') or {}
    for k in ('hotel', 'vehicle', 'roommateRule', 'tripPhone', 'complaintContact'):
        if (have.get(k) or None) != (body.get('facts', {}).get(k) or None):
            return True
    meals = lambda plan: [(d.get('breakfast'), d.get('lunch'), d.get('dinner')) for d in (plan or [])]
    return meals(t.get('plan')) != meals(body.get('plan')) or t.get('included') != body.get('included') or t.get('excluded') != body.get('excluded')


def env(key):
    if os.environ.get(key):
        return os.environ[key]
    f = ROOT / '.env'
    if f.exists():
        for line in f.read_text().splitlines():
            if line.startswith(key + '='):
                return line.split('=', 1)[1].strip().strip('"').strip("'")
    return ''


def ensure_secret(key):
    """Env/.env value, else generate one and append it to .env. Never prints the value."""
    v = env(key)
    if v:
        return v
    v = secrets.token_urlsafe(18) + 'a1'
    f = ROOT / '.env'
    text = f.read_text() if f.exists() else ''
    with f.open('a') as fh:
        fh.write(('' if not text or text.endswith('\n') else '\n') + f'{key}={v}\n')
    os.environ[key] = v
    print('  (yeni şifre .env dosyasına yazıldı)')
    return v


def call(method, path, body=None, token=None, raw=None, ctype='application/json'):
    h = {'Content-Type': ctype}
    if token:
        h['Authorization'] = 'Bearer ' + token
    data = raw if raw is not None else (json.dumps(body).encode() if body is not None else None)
    try:
        with urllib.request.urlopen(urllib.request.Request(BASE + path, data=data, method=method, headers=h), timeout=60) as r:
            b = r.read()
            return r.status, json.loads(b) if b else {}
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read())
        except ValueError:
            return e.code, {}


def must(method, path, body=None, token=None):
    s, b = call(method, path, body, token)
    if s not in (200, 201):
        sys.exit(f'  [FAIL:{s}] {method} {path} {str(b)[:160]}')
    return b.get('data')


def multipart(path, token, fields, filename, ctype_file, content):
    boundary = '----seed' + uuid.uuid4().hex
    parts = [f'--{boundary}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode()
             for k, v in fields.items() if v]
    parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="{filename}"\r\n'
                 f'Content-Type: {ctype_file}\r\n\r\n'.encode() + content + b'\r\n')
    parts.append(f'--{boundary}--\r\n'.encode())
    s, b = call('POST', path, token=token, raw=b''.join(parts), ctype='multipart/form-data; boundary=' + boundary)
    if s != 201:
        sys.exit(f'  [FAIL:{s}] yükleme {path} {str(b)[:160]}')
    return b['data']


def psql(db, sql):
    r = subprocess.run(['docker', 'exec', 'waylo-postgres', 'psql', '-U', 'waylo', '-d', db, '-tAc', sql],
                       capture_output=True, text=True)
    return r.stdout.strip()


def partner_login(pw):
    s, _ = call('POST', '/api/auth/register', {'firstName': AGENCY['first'], 'lastName': AGENCY['last'],
                                               'email': AGENCY['email'], 'password': pw})
    if s in (200, 201):
        psql('auth_db', f"UPDATE users SET email_verified = true WHERE email = '{AGENCY['email']}'")
        time.sleep(13)  # gateway register limit 5/min
    s, b = call('POST', '/api/auth/login', {'email': AGENCY['email'], 'password': pw})
    if s != 200:
        sys.exit(f'  [FAIL:{s}] acente girişi {AGENCY["email"]}')
    return b['data']['token']


def ensure_agency(partner, admin):
    mine = call('GET', '/api/me/memberships', token=partner)[1].get('data') or []
    org = next((m.get('organizationId') for m in mine if m.get('organizationName') == AGENCY['name']), None)
    if not org:
        org = must('POST', '/api/organizations', {'name': AGENCY['name'], 'businessType': 'TRAVEL_AGENCY', 'legalType': 'COMPANY'},
                   partner)['id']
        print(f'  [NEW] acente {AGENCY["name"]}')
    status = next((m.get('organizationStatus') for m in mine if m.get('organizationId') == org), 'PENDING')
    if status == 'PENDING':
        call('POST', f'/api/admin/organizations/{org}/approve', token=admin)
    rates = call('GET', '/api/admin/commission-rates', token=admin)[1].get('data') or []
    if not any(r.get('vertical') == 'TOUR' and str(r.get('supplierOrganizationId')) == org for r in rates):
        must('POST', '/api/admin/commission-rates', {'vertical': 'TOUR', 'supplierOrganizationId': org, 'rate': 0.1000}, token=admin)
        print('  [NEW] TOUR komisyonu %10 (yalnız bu acente)')
    return org


def ensure_documents(P, partner, admin, org):
    have = must('GET', P + '/agency-documents', token=partner) or []
    far = str(datetime.date.today() + datetime.timedelta(days=700))
    for dtype, number in (('TURSAB_CERTIFICATE', AGENCY['tursab']), ('TAX_CERTIFICATE', demo_tax.demo_vkn('seed-acente-gezgin-rota'))):
        doc = next((d for d in have if d['type'] == dtype and d['status'] in ('PENDING', 'APPROVED')), None)
        if not doc:
            doc = multipart(P + '/agency-documents', partner, {'type': dtype, 'documentNumber': number, 'validUntil': far},
                            'belge.pdf', 'application/pdf', PDF)
            print(f'  [NEW] belge {dtype}')
        if doc['status'] == 'PENDING':
            must('POST', f"/api/admin/agency-documents/{doc['id']}/approve", token=admin)
    # TOUR-TRUST-CONTRACT 1: the compulsory package tour insurance. Clearly invented sample, no real insurer or policy.
    doc = next((d for d in have if d['type'] == 'PACKAGE_TOUR_INSURANCE' and d['status'] in ('PENDING', 'APPROVED')), None)
    if not doc:
        doc = multipart(P + '/agency-documents', partner, {
            'type': 'PACKAGE_TOUR_INSURANCE', 'documentNumber': 'ORNEK-0000-DEMO', 'insurer': 'ÖRNEK Sigorta A.Ş. (demo)',
            'validFrom': str(datetime.date.today() - datetime.timedelta(days=1)), 'validUntil': far}, 'police.pdf', 'application/pdf', PDF)
        print('  [NEW] belge PACKAGE_TOUR_INSURANCE (örnek poliçe)')
    if doc['status'] == 'PENDING':
        must('POST', f"/api/admin/agency-documents/{doc['id']}/approve", token=admin)


def manifest():
    rows = json.loads((MEDIA / 'manifest.json').read_text())
    return {r['file']: r for r in rows}


def note_author(author, limit=80):
    a = ' '.join(str(author or '').split())
    if len(a) <= limit:
        return a
    cut = a[:limit]
    sp = cut.rfind(' ')
    return (cut[:sp] if sp > 0 else cut).rstrip(' ,;.') + '…'


def ensure_tour(P, partner, admin, spec, media):
    title = spec['body']['title']
    tours = must('GET', P + '/tours', token=partner) or []
    t = next((x for x in tours if x['title'] == title), None)
    if not t:
        t = must('POST', P + '/tours', spec['body'], partner)
        print(f'  [NEW] tur {title}')
    t = must('GET', P + f"/tours/{t['id']}", token=partner)
    tid = t['id']
    if needs_sync(t, spec['body']):
        if t['status'] in ('PUBLISHED', 'PENDING_REVIEW'):
            must('POST', P + f'/tours/{tid}/withdraw', {}, partner)
        body = dict(spec['body'])
        body['facts'] = dict(body.get('facts') or {}, salesCloseHours=(t.get('facts') or {}).get('salesCloseHours') or 24)
        s, b = call('PUT', P + f'/tours/{tid}', body, partner)
        if s != 200:
            # m.10: a tour with sold future departures keeps its essentials; it goes back on sale unchanged
            print(f'  [SKIP] {title}: güncellenmedi ({s} {(b or {}).get("error") or (b or {}).get("message")})')
        else:
            print(f'  [UPD] {title}: otel, araç, oda kuralı, telefon, öğünler')
        t = must('GET', P + f'/tours/{tid}', token=partner)
    if not t['photos'] and t['status'] in ('DRAFT', 'REJECTED'):
        for name in spec['photos']:
            e = media.get(name)
            if not e or not (MEDIA / name).exists():
                sys.exit(f'  [FAIL] fotoğraf yok: {name} (fetch_hotel_photos.py)')
            credit = f'Fotoğraf: {note_author(e["author"])} · {e["license"]} · Wikimedia Commons'
            multipart(P + f'/tours/{tid}/photos', partner, {'credit': credit}, name, 'image/jpeg', (MEDIA / name).read_bytes())
        print(f'  [NEW] {len(spec["photos"])} fotoğraf')
    have = {(d['date'], d['time'][:5]) for d in t['departures']}
    for date, tm, cap, minp, state in spec['departures']:
        if (date, tm) not in have:
            d = must('POST', P + f'/tours/{tid}/departures', {'date': date, 'time': tm, 'capacity': cap, 'minPeople': minp}, partner)
            if state:
                must('POST', P + f"/tours/{tid}/departures/{d['id']}/state", {'state': state}, partner)
            print(f'  [NEW] kalkış {date} {tm}')
    t = must('GET', P + f'/tours/{tid}', token=partner)
    if t['status'] in ('DRAFT', 'REJECTED'):
        must('POST', P + f'/tours/{tid}/submit', {}, partner)
        t['status'] = 'PENDING_REVIEW'
    if t['status'] == 'PENDING_REVIEW':
        for ph in t['photos']:
            if ph['review'] == 'PENDING':
                must('POST', f"/api/admin/tours/photos/{ph['id']}/approve", {}, admin)
        must('POST', f'/api/admin/tours/{tid}/publish', {}, admin)
        print(f'  [OK] yayında: {title}')
    return tid


def remove(admin):
    org = psql('auth_db', f"SELECT id FROM organizations WHERE name = '{AGENCY['name']}' AND business_type = 'TRAVEL_AGENCY' LIMIT 1")
    if not org:
        print('Demo acente yok, silinecek bir şey yok.')
    else:
        if org_cleanup.has_money_or_orders([org]):
            sys.exit(f'HATA: {AGENCY["name"]} siparişli veya para kaydı var, silinmedi')
        q = f"'{org}'"
        keys = psql('package_booking_db', f"SELECT p.storage_key FROM tour_photos p JOIN tours t ON t.id = p.tour_id WHERE t.organization_id = {q} "
                                          f"UNION ALL SELECT storage_key FROM agency_documents WHERE organization_id = {q}").split()
        for k in keys:
            if k and all(c in '0123456789abcdef-' for c in k):
                subprocess.run(['docker', 'exec', 'waylo-package-booking-service', 'rm', '-f', '/data/tour-files/' + k], capture_output=True)
        for sql in (f'DELETE FROM tour_holds WHERE organization_id = {q}',
                    f'DELETE FROM tour_photos WHERE tour_id IN (SELECT id FROM tours WHERE organization_id = {q})',
                    f'DELETE FROM tour_departures WHERE tour_id IN (SELECT id FROM tours WHERE organization_id = {q})',
                    f'DELETE FROM tours WHERE organization_id = {q}',
                    f'DELETE FROM agency_documents WHERE organization_id = {q}'):
            psql('package_booking_db', sql)
        org_cleanup.delete_org_rows([org])
        print(f'  [DEL] {AGENCY["name"]} ve turları')
    org_cleanup.delete_users([AGENCY['email']])
    print(f'  [DEL] hesap {AGENCY["email"]}')


def main():
    admin_email = env('SEED_ADMIN_EMAIL') or env('WAYLO_BOOTSTRAP_ADMIN_EMAIL')
    admin_pw = env('SEED_ADMIN_PASSWORD') or env('WAYLO_BOOTSTRAP_ADMIN_PASSWORD')
    s, b = call('POST', '/api/auth/login', {'email': admin_email, 'password': admin_pw})
    if s != 200:
        sys.exit(f'HATA: admin girişi ({s})')
    admin = b['data']['token']
    if '--remove' in sys.argv:
        remove(admin)
        return
    pw = ensure_secret('SEED_AGENCY_PASSWORD')
    partner = partner_login(pw)
    org = ensure_agency(partner, admin)
    P = f'/api/partner/organizations/{org}'
    ensure_documents(P, partner, admin, org)
    media = manifest()
    for spec in TOURS:
        ensure_tour(P, partner, admin, spec, media)
    print(f'Hazır: {AGENCY["name"]} ({AGENCY["email"]}), {len(TOURS)} tur. Kaldırmak için: python3 scripts/seed-tours.py --remove')


if __name__ == '__main__':
    main()
