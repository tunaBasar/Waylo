#!/usr/bin/env python3
"""Seed a demo domestic FLIGHT network: routes in both directions between İstanbul (IST, SAW) and the main Turkish
leisure and business airports, three airlines with neutral invented names (the existing "Waylo Air" is one of them),
2 to 5 departures a day on the busy routes and 1 to 2 on the small ones, realistic 2026 fares and block times.

Uses the admin flight-schedule API only (INVENTORY-AUTOMATION-CONTRACT section 4): POST /api/flights/schedules creates a
recurring schedule and the server-side generator creates the flights and seats for the horizon, then POST
/api/flights/schedules/apply tops up every schedule. Each flight gets the number schedule code + yy + day of year
(for example WD201 on day 339 of 2026 gives WD20126339), so numbers are unique per airline by construction.

Idempotent: schedules are matched by code (GET /api/flights/schedules), airports by IATA code (GET /api/airports),
so a second run creates nothing new. Missing airports are created through POST /api/airports with the Turkish names
of the flight-service V4/V5 migrations. Prints what it did.

Credentials come from the environment or .env (never printed):
  SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD   (fallback WAYLO_BOOTSTRAP_ADMIN_*)
"""
import datetime
import json
import os
import pathlib
import sys
import urllib.error
import urllib.request

BASE = os.environ.get('SEED_BASE', 'http://localhost:8080')
ROOT = pathlib.Path(__file__).resolve().parent.parent
WEEKDAYS = ('MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY')
HORIZON_DAYS = 60
TZ = 'Europe/Istanbul'

# code -> (name, city, latitude, longitude). Names and cities are the V4/V5 migration spelling.
AIRPORTS = {
    'IST': ('İstanbul Havalimanı', 'İstanbul', 41.2753, 28.7519),
    'SAW': ('İstanbul Sabiha Gökçen Havalimanı', 'İstanbul', 40.8986, 29.3092),
    'ESB': ('Ankara Esenboğa Havalimanı', 'Ankara', 40.1281, 32.9951),
    'ADB': ('İzmir Adnan Menderes Havalimanı', 'İzmir', 38.2924, 27.1570),
    'AYT': ('Antalya Havalimanı', 'Antalya', 36.8987, 30.8005),
    'DLM': ('Muğla Dalaman Havalimanı', 'Muğla', 36.7131, 28.7925),
    'BJV': ('Milas-Bodrum Havalimanı', 'Bodrum', 37.2506, 27.6643),
    'GZP': ('Gazipaşa-Alanya Havalimanı', 'Alanya', 36.2993, 32.3012),
    'TZX': ('Trabzon Havalimanı', 'Trabzon', 40.9951, 39.7897),
    'ASR': ('Kayseri Erkilet Havalimanı', 'Kayseri', 38.7704, 35.4954),
    'NAV': ('Nevşehir Kapadokya Havalimanı', 'Nevşehir', 38.7719, 34.5345),
    'DNZ': ('Denizli Çardak Havalimanı', 'Denizli', 37.7856, 29.7013),
}

# Three airlines with neutral invented names. prefix = 2-letter schedule code prefix, factor = fare level.
AIRLINES = [
    {'name': 'Waylo Air', 'prefix': 'WD', 'first': 201, 'factor': 1.00},
    {'name': 'Mavi Ufuk Hava Yolları', 'prefix': 'MU', 'first': 101, 'factor': 0.93},
    {'name': 'Ege Kanat Havacılık', 'prefix': 'EK', 'first': 101, 'factor': 1.06},
]

# Departure slots (local time) by departures per day, spread from early morning to late evening.
SLOTS = {
    5: ('06:30', '09:15', '12:40', '16:20', '20:45'),
    4: ('07:00', '11:30', '16:00', '21:15'),
    3: ('07:30', '13:30', '19:45'),
    2: ('08:30', '18:15'),
    1: ('11:00',),
}
RETURN_SHIFT_MIN = 35  # the opposite direction leaves a bit later so both directions are not identical

# (from, to, block minutes, base economy fare TRY, departures per day). Each route is created in both directions.
ROUTES = [
    ('IST', 'AYT', 85, 1900, 5),
    ('SAW', 'AYT', 85, 1750, 4),
    ('IST', 'ADB', 70, 1600, 5),
    ('SAW', 'ADB', 70, 1500, 2),
    ('IST', 'ESB', 65, 1500, 5),
    ('SAW', 'ESB', 65, 1450, 3),
    ('IST', 'DLM', 80, 1800, 2),
    ('SAW', 'DLM', 80, 1750, 1),
    ('IST', 'BJV', 80, 1900, 3),
    ('SAW', 'BJV', 80, 1800, 1),
    ('IST', 'NAV', 80, 1900, 2),
    ('SAW', 'NAV', 80, 1850, 1),
    ('IST', 'ASR', 90, 1850, 2),
    ('SAW', 'ASR', 90, 1800, 1),
    ('IST', 'TZX', 115, 2300, 3),
    ('SAW', 'TZX', 115, 2200, 2),
    ('IST', 'GZP', 95, 1950, 1),
    ('SAW', 'GZP', 95, 1900, 1),
    ('IST', 'DNZ', 75, 1700, 1),
    ('ESB', 'AYT', 70, 1700, 3),
    ('ESB', 'ADB', 75, 1600, 2),
    ('ADB', 'AYT', 65, 1500, 1),
]

ECONOMY_MIN, ECONOMY_MAX, BUSINESS_FACTOR = 1300, 3200, 2.5


def env(key):
    if os.environ.get(key):
        return os.environ[key]
    f = ROOT / '.env'
    if f.exists():
        for line in f.read_text().splitlines():
            if line.startswith(key + '='):
                return line.split('=', 1)[1].strip().strip('"').strip("'")
    return ''


def call(method, path, body=None, token=None):
    h = {'Content-Type': 'application/json'}
    if token:
        h['Authorization'] = 'Bearer ' + token
    data = json.dumps(body).encode() if body is not None else None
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
        sys.exit(f'  [HATA:{s}] {method} {path} {str(b)[:160]}')
    return b.get('data')


def hour_factor(hhmm):
    h = int(hhmm[:2])
    if h < 7:
        return 0.88
    if h < 10:
        return 1.08
    if h < 16:
        return 1.00
    if h < 21:
        return 1.12
    return 0.90


def fares(base, hhmm, airline):
    eco = base * hour_factor(hhmm) * airline['factor']
    eco = int(round(min(max(eco, ECONOMY_MIN), ECONOMY_MAX) / 5.0) * 5)
    return eco, int(round(eco * BUSINESS_FACTOR / 5.0) * 5)


def shift(hhmm, minutes):
    t = datetime.datetime.strptime(hhmm, '%H:%M') + datetime.timedelta(minutes=minutes)
    return t.strftime('%H:%M')


def plan():
    """Deterministic list of schedule specs. Codes only depend on the order of ROUTES, so re-runs match."""
    counters = {a['prefix']: a['first'] for a in AIRLINES}
    specs = []
    for ri, (a, b, minutes, base, per_day) in enumerate(ROUTES):
        for direction, (src, dst) in enumerate(((a, b), (b, a))):
            for si, slot in enumerate(SLOTS[per_day]):
                airline = AIRLINES[(ri + si + direction) % len(AIRLINES)]
                hhmm = shift(slot, RETURN_SHIFT_MIN) if direction else slot
                code = f'{airline["prefix"]}{counters[airline["prefix"]]}'
                counters[airline['prefix']] += 1
                eco, biz = fares(base, hhmm, airline)
                specs.append({'code': code, 'airline': airline['name'], 'from': src, 'to': dst, 'time': hhmm,
                              'minutes': minutes, 'eco': eco, 'biz': biz})
    return specs


def schedule_body(s):
    return {
        'code': s['code'], 'airline': s['airline'], 'departureAirportCode': s['from'], 'arrivalAirportCode': s['to'],
        'weekdays': list(WEEKDAYS), 'departureTime': s['time'], 'durationMinutes': s['minutes'],
        'validFrom': str(datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=3))).date()),
        'validTo': None, 'horizonDays': HORIZON_DAYS,
        'cabins': [
            {'seatType': 'BUSINESS', 'price': s['biz'], 'fromRow': 1, 'toRow': 3, 'letters': 'ACDF'},
            {'seatType': 'ECONOMY', 'price': s['eco'], 'fromRow': 4, 'toRow': 27, 'letters': 'ABCDEF'},
        ],
    }


def ensure_airports(admin, needed):
    have = {a['iataCode'] for a in (must('GET', '/api/airports', token=admin) or [])}
    created = 0
    for code in sorted(needed):
        if code in have:
            continue
        name, city, lat, lon = AIRPORTS[code]
        must('POST', '/api/airports', {'iataCode': code, 'name': name, 'city': city, 'country': 'Türkiye',
                                       'timezone': TZ, 'latitude': lat, 'longitude': lon}, admin)
        created += 1
        print(f'  [OK] havalimanı {code} {name}')
    print(f'  [OK] {len(needed)} havalimanı ({created} yeni)')


def main():
    email = env('SEED_ADMIN_EMAIL') or env('WAYLO_BOOTSTRAP_ADMIN_EMAIL')
    pw = env('SEED_ADMIN_PASSWORD') or env('WAYLO_BOOTSTRAP_ADMIN_PASSWORD')
    if not (email and pw):
        sys.exit('HATA: admin bilgisi gerekli (SEED_ADMIN_* veya WAYLO_BOOTSTRAP_ADMIN_*)')
    s, b = call('POST', '/api/auth/login', {'email': email, 'password': pw})
    if s != 200:
        sys.exit(f'HATA: admin girişi başarısız ({s})')
    admin = b['data']['token']

    specs = plan()
    ensure_airports(admin, {c for sp in specs for c in (sp['from'], sp['to'])})

    existing = {x['code'] for x in (must('GET', '/api/flights/schedules', token=admin) or [])}
    made = skipped = flights = 0
    per_airline = {}
    for sp in specs:
        if sp['code'] in existing:
            skipped += 1
            continue
        res = must('POST', '/api/flights/schedules', schedule_body(sp), admin) or {}
        made += 1
        flights += int((res.get('summary') or {}).get('created') or 0)
        per_airline[sp['airline']] = per_airline.get(sp['airline'], 0) + 1
    summ = must('POST', '/api/flights/schedules/apply', None, admin) or {}
    flights += int(summ.get('created') or 0)

    routes = len(ROUTES) * 2
    print(f'  [OK] {routes} rota (iki yön), günlük toplam {len(specs)} kalkış')
    for name, n in per_airline.items():
        print(f'  [OK] {name}: {n} yeni sefer planı')
    print(f'  [OK] {made} yeni sefer planı ({skipped} mevcut), {flights} yeni uçuş '
          f'({HORIZON_DAYS} günlük ufuk), mevcut uçuşlar atlandı: {int(summ.get("skippedExisting") or 0)}')


main()
