#!/usr/bin/env python3
"""Seed a demo CAR RENTAL network: three rental companies with neutral invented names (CAR_RENTAL, COMPANY), approved,
with branches at the airports and city centres where Waylo sells hotels (İstanbul IST and SAW and city, Antalya airport
and city, İzmir ADB and city, Ankara ESB, Dalaman, Bodrum BJV, Kapadokya Göreme, Trabzon, Bursa), fleets of 3 to 8 units
per branch, per-branch category rates (realistic 2026 TRY), one-way routes between nearby branches of the same company,
and approved documents (tiny valid PDF) for every organization and every vehicle.

Uses the public partner and admin APIs only, like seed-car-partner.py. Idempotent: organizations, branches, vehicles and
documents that exist (matched by name, branch name, plate and document type) are reused, rates and one-way routes are
written with the same values (PUT), so a second run creates nothing new. Prints what it did.

Credentials come from the environment or .env (never printed):
  SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD   (fallback WAYLO_BOOTSTRAP_ADMIN_*)
  SEED_CAR_PARTNER_PASSWORD                (generated into .env when missing; shared by the seed company accounts)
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

BASE = os.environ.get('SEED_BASE', 'http://localhost:8080')
ROOT = pathlib.Path(__file__).resolve().parent.parent
PDF = sample_pdf.make_pdf(('Waylo', 'ÖRNEK BELGE', 'Demo isletme belgesi'))  # a real page, the preview shows it

# Branch hours: airports open all day (close must be after open, so 23:59), city branches 08:00-22:00.
AIR = ('00:00:00', '23:59:00')
AIR_DAY = ('06:00:00', '23:59:00')
CITY = ('08:00:00', '22:00:00')

# Vehicle templates: key -> (brand, model, category, transmission, fuel, seats)
MODELS = {
    'egea': ('Fiat', 'Egea', 'ECONOMY', 'MANUAL', 'DIESEL', 5),
    'clio': ('Renault', 'Clio', 'ECONOMY', 'MANUAL', 'PETROL', 5),
    'i20': ('Hyundai', 'i20', 'ECONOMY', 'AUTOMATIC', 'PETROL', 5),
    'clio_a': ('Renault', 'Clio', 'ECONOMY', 'AUTOMATIC', 'PETROL', 5),
    'megane': ('Renault', 'Megane', 'COMPACT', 'MANUAL', 'DIESEL', 5),
    'corolla': ('Toyota', 'Corolla', 'COMPACT', 'AUTOMATIC', 'HYBRID', 5),
    'octavia': ('Skoda', 'Octavia', 'MIDSIZE', 'AUTOMATIC', 'DIESEL', 5),
    'duster': ('Dacia', 'Duster', 'SUV', 'MANUAL', 'DIESEL', 5),
    'p2008': ('Peugeot', '2008', 'SUV', 'AUTOMATIC', 'PETROL', 5),
    'passat': ('Volkswagen', 'Passat', 'FULLSIZE', 'AUTOMATIC', 'DIESEL', 5),
    'caddy': ('Volkswagen', 'Caddy', 'MINIVAN', 'MANUAL', 'DIESEL', 7),
    'tourneo': ('Ford', 'Tourneo Custom', 'VAN', 'MANUAL', 'DIESEL', 9),
}

# Base daily rate (TRY, manual) per category, 2026 level. Automatic costs about 12 percent more.
BASE_DAILY = {'ECONOMY': 1200, 'COMPACT': 1800, 'MIDSIZE': 2400, 'SUV': 2750, 'FULLSIZE': 3300, 'MINIVAN': 3100, 'VAN': 3400}
DEPOSIT = {'ECONOMY': 5000, 'COMPACT': 6000, 'MIDSIZE': 8000, 'SUV': 10000, 'FULLSIZE': 12000, 'MINIVAN': 9000, 'VAN': 10000}
KM = {'ECONOMY': 300, 'COMPACT': 350, 'MIDSIZE': 400, 'SUV': 400, 'FULLSIZE': 450, 'MINIVAN': 400, 'VAN': 400}
EXTRA_KM = {'ECONOMY': 6, 'COMPACT': 7, 'MIDSIZE': 8, 'SUV': 9, 'FULLSIZE': 10, 'MINIVAN': 9, 'VAN': 10}
MIN_AGE = {'ECONOMY': 21, 'COMPACT': 21, 'MIDSIZE': 23, 'SUV': 23, 'FULLSIZE': 25, 'MINIVAN': 25, 'VAN': 25}
MIN_LICENCE = {'ECONOMY': 1, 'COMPACT': 1, 'MIDSIZE': 2, 'SUV': 2, 'FULLSIZE': 3, 'MINIVAN': 3, 'VAN': 3}

# Company: branches are (key, plate city code, city, name, address, phone, hours, price factor, fleet {model key: units}).
# One-way routes are (from key, to key, fee TRY) and are created in both directions.
COMPANIES = [
    {
        'name': 'Pusula Araç Kiralama', 'email': 'seed-arac-pusula@waylo.test', 'tag': 'PSL', 'first': 101,
        'branches': [
            ('IST', '34', 'İstanbul', 'Pusula İstanbul Havalimanı (IST)', 'İstanbul Havalimanı Gelen Yolcu Salonu, Tayakadın Mah., Arnavutköy',
             '+902120000101', AIR, 1.10, {'egea': 2, 'i20': 1, 'corolla': 1, 'duster': 1, 'passat': 1}),
            ('SAW', '34', 'İstanbul', 'Pusula Sabiha Gökçen Havalimanı (SAW)', 'Sabiha Gökçen Uluslararası Havalimanı Dış Hatlar Gelen Yolcu Salonu, Pendik',
             '+902160000102', AIR, 1.08, {'clio': 2, 'i20': 1, 'megane': 1, 'p2008': 1}),
            ('IST_CITY', '34', 'İstanbul', 'Pusula Şişli Şehir Ofisi', 'Halaskargazi Cad. No: 215, Harbiye, Şişli',
             '+902120000103', CITY, 1.00, {'egea': 1, 'clio_a': 1, 'corolla': 1, 'octavia': 1}),
            ('ANK', '06', 'Ankara', 'Pusula Ankara Esenboğa Havalimanı (ESB)', 'Esenboğa Havalimanı İç Hatlar Gelen Yolcu Salonu, Çubuk',
             '+903120000104', AIR, 1.00, {'egea': 2, 'i20': 1, 'corolla': 1, 'duster': 1}),
            ('NEV', '50', 'Göreme', 'Pusula Göreme Ofisi', 'Müze Yolu Cad. No: 12, Göreme, Nevşehir',
             '+903840000105', CITY, 0.95, {'clio': 1, 'duster': 2, 'p2008': 1}),
            ('BUR', '16', 'Bursa', 'Pusula Bursa Şehir Ofisi', 'Fevzi Çakmak Cad. No: 48, Osmangazi, Bursa',
             '+902240000106', CITY, 0.92, {'egea': 2, 'clio_a': 1, 'megane': 1}),
        ],
        'routes': [('IST', 'SAW', 350), ('IST', 'IST_CITY', 450), ('SAW', 'IST_CITY', 300), ('IST', 'BUR', 1500),
                   ('SAW', 'BUR', 1300), ('ANK', 'NEV', 2200)],
    },
    {
        'name': 'Lacivert Rent Filo', 'email': 'seed-arac-lacivert@waylo.test', 'tag': 'LCV', 'first': 301,
        'branches': [
            ('AYT', '07', 'Antalya', 'Lacivert Antalya Havalimanı (AYT)', 'Antalya Havalimanı Dış Hatlar Gelen Yolcu Salonu, Havalimanı Cad., Muratpaşa',
             '+902420000301', AIR, 1.12, {'egea': 2, 'i20': 2, 'corolla': 1, 'duster': 1, 'p2008': 1, 'caddy': 1}),
            ('AYT_CITY', '07', 'Antalya', 'Lacivert Antalya Şehir Ofisi', 'Fevzi Çakmak Cad. No: 77, Muratpaşa, Antalya',
             '+902420000302', CITY, 1.00, {'clio': 2, 'clio_a': 1, 'megane': 1, 'duster': 1}),
            ('ADB', '35', 'İzmir', 'Lacivert İzmir Adnan Menderes Havalimanı (ADB)', 'Adnan Menderes Havalimanı Dış Hatlar Gelen Yolcu Salonu, Gaziemir',
             '+902320000303', AIR, 1.05, {'egea': 2, 'i20': 1, 'corolla': 1, 'duster': 1, 'octavia': 1}),
            ('ADB_CITY', '35', 'İzmir', 'Lacivert İzmir Alsancak Ofisi', 'Atatürk Cad. No: 210, Alsancak, Konak, İzmir',
             '+902320000304', CITY, 1.00, {'clio': 1, 'clio_a': 1, 'megane': 1, 'p2008': 1}),
            ('DLM', '48', 'Dalaman', 'Lacivert Dalaman Havalimanı (DLM)', 'Dalaman Havalimanı Dış Hatlar Gelen Yolcu Salonu, Ortaca, Muğla',
             '+902520000305', AIR_DAY, 1.10, {'egea': 1, 'i20': 2, 'duster': 1, 'p2008': 1}),
            ('BJV', '48', 'Bodrum', 'Lacivert Bodrum Milas Havalimanı (BJV)', 'Milas-Bodrum Havalimanı Gelen Yolcu Salonu, Milas, Muğla',
             '+902520000306', AIR_DAY, 1.12, {'clio': 1, 'i20': 2, 'corolla': 1, 'duster': 1, 'caddy': 1}),
        ],
        'routes': [('AYT', 'AYT_CITY', 300), ('ADB', 'ADB_CITY', 250), ('DLM', 'BJV', 1700), ('AYT', 'DLM', 2600),
                   ('BJV', 'ADB', 3200)],
    },
    {
        'name': 'Bereket Filo Kiralama', 'email': 'seed-arac-bereket@waylo.test', 'tag': 'BRK', 'first': 501,
        'branches': [
            ('IST', '34', 'İstanbul', 'Bereket İstanbul Havalimanı (IST)', 'İstanbul Havalimanı Dış Hatlar Gelen Yolcu Salonu, Tayakadın Mah., Arnavutköy',
             '+902120000501', AIR, 1.05, {'clio': 2, 'i20': 1, 'megane': 1, 'p2008': 1, 'tourneo': 1}),
            ('ANK', '06', 'Ankara', 'Bereket Ankara Esenboğa Havalimanı (ESB)', 'Esenboğa Havalimanı Dış Hatlar Gelen Yolcu Salonu, Çubuk',
             '+903120000502', AIR, 0.98, {'clio': 1, 'i20': 1, 'corolla': 1, 'duster': 1, 'passat': 1}),
            ('TZX', '61', 'Trabzon', 'Bereket Trabzon Havalimanı (TZX)', 'Trabzon Havalimanı Gelen Yolcu Salonu, Yomra, Trabzon',
             '+904620000503', AIR_DAY, 1.00, {'egea': 1, 'clio_a': 1, 'duster': 2, 'p2008': 1}),
            ('AYT', '07', 'Antalya', 'Bereket Antalya Havalimanı (AYT)', 'Antalya Havalimanı İç Hatlar Gelen Yolcu Salonu, Havalimanı Cad., Muratpaşa',
             '+902420000504', AIR, 1.08, {'egea': 2, 'clio_a': 1, 'corolla': 1, 'duster': 1, 'caddy': 1}),
            ('ADB', '35', 'İzmir', 'Bereket İzmir Adnan Menderes Havalimanı (ADB)', 'Adnan Menderes Havalimanı İç Hatlar Gelen Yolcu Salonu, Gaziemir',
             '+902320000505', AIR, 1.02, {'egea': 1, 'i20': 1, 'megane': 1, 'p2008': 1}),
            ('NEV', '50', 'Göreme', 'Bereket Kapadokya Göreme Ofisi', 'Göreme Kasabası Uçhisar Yolu No: 4, Göreme, Nevşehir',
             '+903840000506', CITY, 0.95, {'clio': 1, 'egea': 1, 'duster': 1}),
        ],
        'routes': [('AYT', 'ADB', 3000), ('IST', 'ANK', 3500), ('ANK', 'NEV', 2100)],
    },
]


def fold(s):
    s = (s or '').strip().replace('İ', 'i').replace('I', 'i').replace('ı', 'i')
    return s.lower().translate(str.maketrans('şğüöç', 'sguoc'))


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


def upload(P, token, dtype, number, valid, vehicle=None):
    boundary = '----seed' + uuid.uuid4().hex
    fields = {'type': dtype, 'documentNumber': number, 'validUntil': valid, 'vehicleId': vehicle}
    parts = [f'--{boundary}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode()
             for k, v in fields.items() if v]
    parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="belge.pdf"\r\n'
                 f'Content-Type: application/pdf\r\n\r\n'.encode() + PDF + b'\r\n')
    parts.append(f'--{boundary}--\r\n'.encode())
    s, b = call('POST', P + '/documents', token=token, raw=b''.join(parts), ctype='multipart/form-data; boundary=' + boundary)
    if s != 201:
        sys.exit(f'  [FAIL:{s}] belge yükleme {dtype} {str(b)[:120]}')
    return b['data']['id']


def partner_login(email, pw):
    s, _ = call('POST', '/api/auth/register', {'firstName': 'Araç', 'lastName': 'Partner', 'email': email, 'password': pw})
    if s in (200, 201):
        subprocess.run(['docker', 'exec', 'waylo-postgres', 'psql', '-U', 'waylo', '-d', 'auth_db', '-tAc',
                        f"UPDATE users SET email_verified = true WHERE email = '{email}'"], check=True, capture_output=True)
        time.sleep(13)  # gateway register limit 5/min
    s, b = call('POST', '/api/auth/login', {'email': email, 'password': pw})
    if s != 200:
        sys.exit(f'  [FAIL:{s}] partner girişi {email}')
    return b['data']['token']


def ensure_company(company, pw, admin):
    partner = partner_login(company['email'], pw)
    mine = call('GET', '/api/me/memberships', token=partner)[1].get('data') or []
    org = next((m.get('organizationId') for m in mine if m.get('organizationName') == company['name']), None)
    created = False
    if not org:
        org = must('POST', '/api/organizations', {'name': company['name'], 'businessType': 'CAR_RENTAL', 'legalType': 'COMPANY'}, partner)['id']
        created = True
    status = next((m.get('organizationStatus') for m in mine if m.get('organizationId') == org), 'PENDING')
    if status == 'PENDING':
        call('POST', f'/api/admin/organizations/{org}/approve', token=admin)
    rates = call('GET', '/api/admin/commission-rates', token=admin)[1].get('data') or []
    if not any(r.get('vertical') == 'CAR' and str(r.get('supplierOrganizationId')) == org for r in rates):
        must('POST', '/api/admin/commission-rates', {'vertical': 'CAR', 'supplierOrganizationId': org, 'rate': 0.1000}, token=admin)
    return partner, org, created


def ensure_branches(P, partner, company):
    existing = must('GET', P + '/branches', token=partner) or []
    have = {fold(b['name']): b['id'] for b in existing}
    city_of = {fold(b['name']): b.get('city') for b in existing}
    ids, new = {}, 0
    for key, _code, city, name, address, phone, hours, _f, _fleet in company['branches']:
        found = have.get(fold(name))
        body = {'name': name, 'city': city, 'address': address, 'phone': phone, 'openTime': hours[0], 'closeTime': hours[1]}
        if not found:
            found = must('POST', P + '/branches', body, partner)['id']
            new += 1
        elif fold(city_of.get(fold(name)) or '') != fold(city):
            # D108: the branch city is the town people travel to (Bodrum, not the province Muğla); keep id and fleet
            must('PUT', f'{P}/branches/{found}', {**body, 'active': True}, partner)
            print(f"  [OK] şube şehri düzeltildi: {name} ({city_of.get(fold(name))} -> {city})")
        ids[key] = found
    return ids, new


def ensure_vehicles(P, partner, company, branch):
    have = {v['plateNumber'].replace(' ', '').upper(): v['id'] for v in must('GET', P + '/vehicles', token=partner) or []}
    seq = company['first']
    vehicles, new = [], 0
    for key, code, _city, _name, _addr, _phone, _hours, _f, fleet in company['branches']:
        n = 0
        for model_key, units in fleet.items():
            brand, model, cat, trans, fuel, seats = MODELS[model_key]
            for _ in range(units):
                plate = f'{code} {company["tag"]} {seq}'
                seq += 1
                year = 2023 + (n % 3)
                n += 1
                vid = have.get(plate.replace(' ', ''))
                if not vid:
                    vid = must('POST', P + '/vehicles', {'homeBranchId': branch[key], 'plateNumber': plate, 'brand': brand,
                                                         'model': model, 'year': year, 'category': cat, 'transmission': trans,
                                                         'fuelType': fuel, 'seatCount': seats}, partner)['id']
                    new += 1
                vehicles.append(vid)
    return vehicles, new


def ensure_documents(P, partner, admin, company, vehicles):
    valid = str(datetime.date.today() + datetime.timedelta(days=365))
    docs = must('GET', P + '/documents', token=partner) or []
    have = {(d.get('vehicleId'), d['type']) for d in docs if d.get('status') != 'REJECTED'}
    tag, new = company['tag'], 0
    if (None, 'RENTAL_AUTHORIZATION') not in have:
        upload(P, partner, 'RENTAL_AUTHORIZATION', f'TURSAB-{tag}-2026', valid)
        new += 1
    if (None, 'TAX_CERTIFICATE') not in have:
        upload(P, partner, 'TAX_CERTIFICATE', demo_tax.demo_vkn(company['name']), None)
        new += 1
    for v in vehicles:
        for t in ('VEHICLE_REGISTRATION', 'RENTAL_INSURANCE', 'TRAFFIC_INSURANCE'):
            if (v, t) not in have:
                upload(P, partner, t, f'{tag}-{t[:3]}-{v[:6]}', valid, v)
                new += 1
    approved = 0
    for d in must('GET', P + '/documents', token=partner) or []:
        if d.get('status') == 'PENDING':
            s, _ = call('POST', f'/api/admin/car-documents/{d["id"]}/approve', token=admin)
            approved += 1 if s in (200, 201) else 0
    return new, approved


def price(cat, trans, factor):
    raw = BASE_DAILY[cat] * (1.12 if trans == 'AUTOMATIC' else 1.0) * factor
    return int(round(raw / 50.0) * 50)


def write_rates_routes(P, partner, company, branch):
    items = []
    for key, _code, _city, _name, _addr, _phone, _hours, factor, fleet in company['branches']:
        kinds = sorted({(MODELS[m][2], MODELS[m][3]) for m in fleet})
        for cat, trans in kinds:
            items.append({'branchId': branch[key], 'category': cat, 'transmission': trans, 'currency': 'TRY',
                          'dailyRate': price(cat, trans, factor), 'depositAmount': DEPOSIT[cat], 'kmLimitPerDay': KM[cat],
                          'extraKmFee': EXTRA_KM[cat], 'minDriverAge': MIN_AGE[cat], 'minLicenseYears': MIN_LICENCE[cat]})
    must('PUT', P + '/rates', {'items': items}, partner)
    routes = []
    for a, b, fee in company['routes']:
        routes.append({'fromBranchId': branch[a], 'toBranchId': branch[b], 'fee': fee, 'currency': 'TRY'})
        routes.append({'fromBranchId': branch[b], 'toBranchId': branch[a], 'fee': fee, 'currency': 'TRY'})
    must('PUT', P + '/one-way-routes', {'routes': routes}, partner)
    return len(items), len(routes)


def main():
    admin_email = env('SEED_ADMIN_EMAIL') or env('WAYLO_BOOTSTRAP_ADMIN_EMAIL')
    admin_pw = env('SEED_ADMIN_PASSWORD') or env('WAYLO_BOOTSTRAP_ADMIN_PASSWORD')
    pw = ensure_secret('SEED_CAR_PARTNER_PASSWORD')
    if not (admin_email and admin_pw and pw):
        sys.exit('HATA: SEED_CAR_PARTNER_PASSWORD (ve admin bilgisi) gerekli')
    admin = must('POST', '/api/auth/login', {'email': admin_email, 'password': admin_pw})['token']

    totals = {'org': 0, 'branch': 0, 'vehicle': 0, 'doc': 0, 'rate': 0, 'route': 0}
    for company in COMPANIES:
        partner, org, created = ensure_company(company, pw, admin)
        P = f'/api/partner/organizations/{org}'
        branch, new_branches = ensure_branches(P, partner, company)
        vehicles, new_vehicles = ensure_vehicles(P, partner, company, branch)
        new_docs, approved = ensure_documents(P, partner, admin, company, vehicles)
        rates, routes = write_rates_routes(P, partner, company, branch)
        totals['org'] += 1 if created else 0
        totals['branch'] += new_branches
        totals['vehicle'] += new_vehicles
        totals['doc'] += new_docs
        totals['rate'] = rates
        print(f'  [OK] {company["name"]}{" (yeni)" if created else ""}: {new_branches} yeni şube ({len(branch)} toplam), '
              f'{new_vehicles} yeni araç ({len(vehicles)} toplam), {new_docs} belge yüklendi, {approved} belge onaylandı, '
              f'{rates} fiyat satırı, {routes} tek yön rotası')
    print(f'  [OK] toplam: {totals["org"]} yeni firma, {totals["branch"]} yeni şube, {totals["vehicle"]} yeni araç, '
          f'{totals["doc"]} yeni belge. Tekrar çalıştırmada yeni kayıt oluşmaz.')


main()
