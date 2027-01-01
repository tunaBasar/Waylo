#!/usr/bin/env python3
"""Seed a demo BUS network (UX-FIXES-CONTRACT 9, D108): real main and resort terminals named by town, four bus companies
with neutral invented names, daily schedules on the main intercity and resort routes in both directions (several
departures a day including night trips), realistic 2026 fares and durations, buses with approved documents (tiny valid
PDF), BUS commission rates.

Uses the public partner and admin APIs only, like seed-bus-partner.py, and the server-side schedule generator
(POST .../trip-schedules, then .../trip-schedules/apply). Idempotent: terminals, organizations, buses and schedules that
exist (matched by name, plate and schedule code) are reused, so a second run creates nothing new. Prints what it did.

Credentials come from the environment or .env (never printed):
  SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD   (fallback WAYLO_BOOTSTRAP_ADMIN_*)
  SEED_BUS_PARTNER_PASSWORD                (generated into .env when missing; shared by the seed company accounts)
Public search stays empty until bus-service runs with BUS_SALES_ENABLED=true (legal gate).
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
WEEKDAYS = ('MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY')
HORIZON_DAYS = 30

# key -> (city, terminal name). The city is what the public search, the planner and the trip context (D106) match on:
# the town people travel to, spelled like the hotel cities ("Bodrum", not the province "Muğla"; D108). A terminal
# that exists under another city (same name) gets its city corrected.
TERMINALS = {
    'IST': ('İstanbul', 'Esenler Otogarı'),
    'IST2': ('İstanbul', 'Alibeyköy Cep Otogarı'),
    'ANK': ('Ankara', 'AŞTİ Otogarı'),
    'IZM': ('İzmir', 'İzmir Otogarı'),
    'ANT': ('Antalya', 'Antalya Otogarı'),
    'BOD': ('Bodrum', 'Bodrum Otogarı'),
    'FET': ('Fethiye', 'Fethiye Otogarı'),
    'NEV': ('Nevşehir', 'Nevşehir Otogarı'),
    'BUR': ('Bursa', 'Bursa Şehirlerarası Otobüs Terminali'),
    'MAR': ('Marmaris', 'Marmaris Otogarı'),
    'MUG': ('Muğla', 'Muğla Otogarı'),
    'KUS': ('Kuşadası', 'Kuşadası Otogarı'),
    'CES': ('Çeşme', 'Çeşme Otogarı'),
    'ALA': ('Alanya', 'Alanya Otogarı'),
    'GOR': ('Göreme', 'Göreme Otogarı'),
    'URG': ('Ürgüp', 'Ürgüp Otogarı'),
    'TZX': ('Trabzon', 'Trabzon Şehirlerarası Otobüs Terminali'),
}

# Routes: (from, to, minutes, fare TRY, departure times). Each route is created in both directions.
COMPANIES = [
    {
        'name': 'Kuzey Yıldızı Turizm', 'email': 'seed-otobus-kuzey@waylo.test', 'plates': ('34 KYT 101', '34 KYT 102'), 'tag': 'KYT',
        'routes': [
            ('IST', 'ANT', 660, 1450, ('17:00', '20:30', '22:00')),
            ('IST', 'ANK', 360, 800, ('08:00', '13:00', '23:30')),
            ('IST2', 'BUR', 210, 450, ('07:30', '12:30', '18:30')),
            ('IST', 'ALA', 780, 1650, ('18:00', '21:00')),
            ('IST', 'GOR', 660, 1350, ('20:30', '22:00')),
            ('IST', 'TZX', 1020, 1850, ('16:00', '19:30')),
        ],
    },
    {
        'name': 'Mavi Hat Seyahat', 'email': 'seed-otobus-mavihat@waylo.test', 'plates': ('06 MHS 201', '06 MHS 202'), 'tag': 'MHS',
        'routes': [
            ('ANK', 'ANT', 480, 1000, ('21:00', '22:30')),
            ('ANK', 'NEV', 240, 500, ('09:00', '22:00')),
            ('ANK', 'IZM', 420, 1000, ('22:00',)),
            ('ANK', 'BOD', 600, 1400, ('20:00', '22:00')),
            ('ANK', 'MAR', 600, 1400, ('20:30',)),
            ('ANK', 'ALA', 570, 1250, ('21:30',)),
            ('ANK', 'GOR', 270, 550, ('08:30', '15:00', '23:00')),
            ('ANK', 'URG', 270, 550, ('09:30', '18:00')),
            ('ANK', 'TZX', 690, 1350, ('19:00', '21:30')),
        ],
    },
    {
        'name': 'Ege Anadolu Ulaşım', 'email': 'seed-otobus-ege@waylo.test', 'plates': ('35 EAU 301', '35 EAU 302'), 'tag': 'EAU',
        'routes': [
            ('IZM', 'ANT', 450, 900, ('09:00', '22:00', '23:30')),
            ('IZM', 'BOD', 210, 450, ('08:00', '14:00')),
            ('IST', 'IZM', 510, 1100, ('21:00', '23:00')),
            ('ANT', 'FET', 270, 400, ('10:00',)),
            ('IZM', 'KUS', 90, 200, ('07:30', '10:00', '13:00', '16:00', '19:00')),
            ('IZM', 'CES', 90, 220, ('08:00', '11:00', '14:00', '17:00', '20:00')),
            ('IZM', 'MAR', 240, 500, ('09:00', '15:00')),
            ('IZM', 'FET', 330, 650, ('08:30', '23:00')),
            ('IZM', 'MUG', 210, 400, ('10:30', '17:30')),
            ('IST', 'KUS', 570, 1300, ('21:30',)),
        ],
    },
    {
        'name': 'Akdeniz Kıyı Turizm', 'email': 'seed-otobus-akdeniz@waylo.test',
        'plates': ('07 AKT 401', '07 AKT 402', '07 AKT 403', '07 AKT 404'), 'tag': 'AKT',
        'routes': [
            ('IST', 'BOD', 720, 1650, ('18:00', '20:30', '21:30')),
            ('IST', 'MAR', 750, 1650, ('19:00', '21:00')),
            ('IST', 'FET', 780, 1700, ('18:30', '20:00')),
            ('ANT', 'ALA', 150, 350, ('08:00', '11:00', '14:00', '17:00', '20:00')),
            ('ANT', 'MAR', 390, 700, ('10:00',)),
            ('ANT', 'GOR', 540, 1000, ('21:00',)),
        ],
    },
]


def fold(s):
    """Turkish-letter-insensitive key: i/İ/ı -> i, ş -> s, ğ -> g, ü -> u, ö -> o, ç -> c, lower case."""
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
    print('  (new password written to .env)')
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


def upload(P, token, dtype, number, valid, bus=None, auth_type=None):
    boundary = '----seed' + uuid.uuid4().hex
    fields = {'type': dtype, 'documentNumber': number, 'validUntil': valid, 'busId': bus, 'authorizationType': auth_type}
    parts = [f'--{boundary}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode()
             for k, v in fields.items() if v]
    parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="belge.pdf"\r\n'
                 f'Content-Type: application/pdf\r\n\r\n'.encode() + PDF + b'\r\n')
    parts.append(f'--{boundary}--\r\n'.encode())
    s, b = call('POST', P + '/documents', token=token, raw=b''.join(parts), ctype='multipart/form-data; boundary=' + boundary)
    if s != 201:
        sys.exit(f'  [FAIL:{s}] upload {dtype}')
    return b['data']['id']


def partner_login(email, pw):
    s, _ = call('POST', '/api/auth/register', {'firstName': 'Otobus', 'lastName': 'Partner', 'email': email, 'password': pw})
    if s in (200, 201):
        subprocess.run(['docker', 'exec', 'waylo-postgres', 'psql', '-U', 'waylo', '-d', 'auth_db', '-tAc',
                        f"UPDATE users SET email_verified = true WHERE email = '{email}'"], check=True, capture_output=True)
        time.sleep(13)  # gateway register limit 5/min
    s, b = call('POST', '/api/auth/login', {'email': email, 'password': pw})
    if s != 200:
        sys.exit(f'  [FAIL:{s}] partner login {email}')
    return b['data']['token']


# BUS-COMPLIANCE section 1: clearly marked demo agent identity, written only when the record is missing or incomplete
DEMO_AGENT = {
    'tradeName': 'Waylo Seyahat Acentası (DEMO)', 'address': 'DEMO adres, Çankaya, Ankara',
    'authorizationNumber': 'F1-DEMO-0001', 'taxOffice': 'DEMO Vergi Dairesi', 'taxNumber': '0000000000',
    'mersisNumber': '0000000000000000', 'phone': '+90 000 000 00 00', 'email': 'acente-demo@waylo.test',
}


def ensure_agent_profile(admin):
    current = call('GET', '/api/admin/bus-agent-profile', token=admin)[1].get('data') or {}
    if current.get('complete'):
        print('  [SKIP] acente bilgileri zaten dolu')
        return
    must('PUT', '/api/admin/bus-agent-profile', DEMO_AGENT, admin)
    print('  [OK] acente bilgileri (DEMO)')


def ensure_terminals(admin):
    terminals = must('GET', '/api/admin/bus-terminals', token=admin) or []
    existing = {(fold(t['city']), fold(t['name'])): t['id'] for t in terminals}
    by_name = {}
    for t in terminals:
        by_name.setdefault(fold(t['name']), []).append(t)
    ids, created, moved = {}, 0, 0
    for key, (city, name) in TERMINALS.items():
        found = existing.get((fold(city), fold(name)))
        if not found and len(by_name.get(fold(name), [])) == 1:
            # same terminal under an older city (D108: "Muğla" -> "Bodrum"): correct the city, keep id and schedules
            old = by_name[fold(name)][0]
            must('PUT', f"/api/admin/bus-terminals/{old['id']}", {'city': city, 'name': name, 'active': True}, admin)
            found = old['id']
            moved += 1
            print(f"  [OK] durak şehri düzeltildi: {name} ({old['city']} -> {city})")
        if not found:
            found = must('POST', '/api/admin/bus-terminals', {'city': city, 'name': name}, admin)['id']
            created += 1
        ids[key] = found
    print(f'  [OK] {len(TERMINALS)} durak ({created} yeni, {moved} şehri düzeltildi)')
    return ids


def ensure_company(company, pw, admin):
    partner = partner_login(company['email'], pw)
    mine = call('GET', '/api/me/memberships', token=partner)[1].get('data') or []
    org = next((m.get('organizationId') for m in mine if m.get('organizationName') == company['name']), None)
    if not org:
        org = must('POST', '/api/organizations', {'name': company['name'], 'businessType': 'BUS', 'legalType': 'COMPANY'}, partner)['id']
        print(f'  [OK] organizasyon {company["name"]}')
    status = next((m.get('organizationStatus') for m in mine if m.get('organizationId') == org), 'PENDING')
    if status == 'PENDING':
        call('POST', f'/api/admin/organizations/{org}/approve', token=admin)
    rates = call('GET', '/api/admin/commission-rates', token=admin)[1].get('data') or []
    if not any(r.get('vertical') == 'BUS' and str(r.get('supplierOrganizationId')) == org for r in rates):
        must('POST', '/api/admin/commission-rates', {'vertical': 'BUS', 'supplierOrganizationId': org, 'rate': 0.0800}, token=admin)
    return partner, org


def ensure_buses(P, partner, admin, company):
    buses = must('GET', P + '/buses', token=partner) or []
    # the service stores plates normalized (no spaces, upper case), so compare in that form
    norm = lambda p: ''.join(p.split()).upper()
    have = {norm(b['plateNumber']): b['id'] for b in buses}
    valid = str(datetime.date.today() + datetime.timedelta(days=365))
    docs, new_buses = [], 0
    for i, plate in enumerate(company['plates']):
        if norm(plate) in have:
            continue
        layout, rows = ('TWO_PLUS_TWO', 12) if i % 2 == 0 else ('TWO_PLUS_ONE', 14)
        have[norm(plate)] = must('POST', P + '/buses', {'plateNumber': plate, 'brand': 'Mercedes', 'model': 'Tourismo', 'year': 2023,
                                                  'layout': layout, 'rowCount': rows}, partner)['id']
        new_buses += 1
        for t in ('VEHICLE_REGISTRATION', 'VEHICLE_CARD', 'TRAFFIC_INSURANCE', 'SEAT_ACCIDENT_INSURANCE'):
            docs.append(upload(P, partner, t, f'{company["tag"]}-{t[:3]}-{plate[-3:]}', valid, have[norm(plate)]))
    # organization-level documents once per company (the list shows what already exists). A transport authorization
    # from before BUS-COMPLIANCE section 2.1 has no D1/B1 type and no longer counts, so a typed one is uploaded.
    existing = [d for d in (must('GET', P + '/documents', token=partner) or []) if not d.get('busId')]
    org_docs = {d['type'] for d in existing if d['type'] != 'TRANSPORT_AUTHORIZATION' or d.get('authorizationType')}
    if 'TRANSPORT_AUTHORIZATION' not in org_docs:
        docs.append(upload(P, partner, 'TRANSPORT_AUTHORIZATION', f'D1-{company["tag"]}-1', valid, auth_type='D1'))
    if 'TAX_CERTIFICATE' not in org_docs:
        docs.append(upload(P, partner, 'TAX_CERTIFICATE', demo_tax.demo_vkn(company['name']), None))
    if 'AGENCY_CONTRACT' not in org_docs:
        docs.append(upload(P, partner, 'AGENCY_CONTRACT', f'ACENTE-{company["tag"]}-1', None))
    for d in docs:
        call('POST', f'/api/admin/bus-documents/{d}/approve', token=admin)
    return [have[norm(p)] for p in company['plates']], new_buses, len(docs)


def schedule_body(bus, code, stops, minutes, price, departure):
    return {
        'busId': bus, 'code': code, 'currency': 'TRY', 'weekdays': list(WEEKDAYS), 'departureTime': departure,
        'validFrom': str(datetime.date.today()), 'validTo': None, 'horizonDays': HORIZON_DAYS,
        'stops': [{'terminalId': stops[0], 'arrivalOffsetMinutes': 0, 'departureOffsetMinutes': 0},
                  {'terminalId': stops[1], 'arrivalOffsetMinutes': minutes, 'departureOffsetMinutes': minutes}],
        'fares': [{'fromSeq': 0, 'toSeq': 1, 'price': price}],
    }


def seed_schedules(P, partner, company, buses, term):
    existing = must('GET', P + '/trip-schedules', token=partner) or []
    if isinstance(existing, dict):
        existing = existing.get('items') or existing.get('content') or []
    codes = {x.get('code') for x in existing}
    made, skipped, n = 0, 0, 0
    for a, b, minutes, price, times in company['routes']:
        for src, dst in ((a, b), (b, a)):
            for hhmm in times:
                code = f'{company["tag"]}-{src}-{dst}-{hhmm.replace(":", "")}'
                if code in codes:
                    skipped += 1
                    continue
                bus = buses[n % len(buses)]
                n += 1
                must('POST', P + '/trip-schedules', schedule_body(bus, code, (term[src], term[dst]), minutes, price, hhmm), partner)
                made += 1
    summ = must('POST', P + '/trip-schedules/apply', None, partner) or {}
    # ScheduleSummary: created, updated, skippedExisting, skippedManual, skippedPast.
    # On re-runs created is 0 because trips already exist, so report existing ones too.
    return made, skipped, int(summ.get('created') or 0) + int(summ.get('updated') or 0) + int(summ.get('skippedExisting') or 0)


def main():
    admin_email = env('SEED_ADMIN_EMAIL') or env('WAYLO_BOOTSTRAP_ADMIN_EMAIL')
    admin_pw = env('SEED_ADMIN_PASSWORD') or env('WAYLO_BOOTSTRAP_ADMIN_PASSWORD')
    pw = ensure_secret('SEED_BUS_PARTNER_PASSWORD')
    if not (admin_email and admin_pw and pw):
        sys.exit('HATA: SEED_BUS_PARTNER_PASSWORD (ve admin bilgisi) gerekli')
    admin = must('POST', '/api/auth/login', {'email': admin_email, 'password': admin_pw})['token']

    term = ensure_terminals(admin)
    ensure_agent_profile(admin)
    total_made = total_trips = 0
    for company in COMPANIES:
        partner, org = ensure_company(company, pw, admin)
        P = f'/api/bus-partner/organizations/{org}'
        buses, new_buses, new_docs = ensure_buses(P, partner, admin, company)
        made, skipped, trips = seed_schedules(P, partner, company, buses, term)
        total_made += made
        total_trips += trips
        print(f'  [OK] {company["name"]}: {new_buses} yeni otobüs, {new_docs} belge onaylandı, '
              f'{made} yeni sefer planı ({skipped} mevcut), {trips} sefer oluşturuldu/mevcut')
    print(f'  [OK] toplam {total_made} sefer planı, {total_trips} sefer. Halka açık arama için BUS_SALES_ENABLED=true gerekir.')


main()
