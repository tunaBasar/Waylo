#!/usr/bin/env python3
"""Fix an EXISTING dev database in place so customers never see ASCII-folded Turkish names, test leftovers or real
airline brands (decision D57). Idempotent: touches only the exact legacy names in the tables below, a second run
finds nothing left to change. Prints every change, never prints credentials.

  bus terminals     admin API   PUT /api/admin/bus-terminals/{id}   (admin login from .env)
  organizations     psql        auth_db.organizations.name           (no admin rename endpoint exists)
  car branches      psql        car_rental_db.branches name + address (partner-only API, so docker exec psql like the tests)
  junk terminals    psql        code-name test terminals (TA96d2a7 ...), their trips and schedules (shared org_cleanup helper)
  real-brand flights  one-off flights (schedule_id null) of the airlines below: cancelled through POST /api/flights/{id}/cancel,
                    then deleted through DELETE /api/flights/{id} only when no hold, order item, check-in or package booking
                    references them. Flights with a schedule_id are never touched.

Run: python3 scripts/fix-demo-names.py   (needs the stack up and docker access, same as scripts/test-bus.py)
"""
import json
import os
import pathlib
import sys
import urllib.error
import urllib.request

BASE = os.environ.get('SEED_BASE', 'http://localhost:8080')
ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import org_cleanup  # noqa: E402

# ---- old -> new mapping (exact legacy names only) ----
BUS_TERMINALS = {  # (city, name) -> (city, name)
    ('Ankara', 'ASTI Otogari'): ('Ankara', 'AŞTİ Otogarı'),
    ('Bolu', 'Bolu Otogari'): ('Bolu', 'Bolu Otogarı'),
    ('İstanbul', 'Esenler Otogari'): ('İstanbul', 'Esenler Otogarı'),
}
ORGANIZATIONS = {  # name -> name (auth_db.organizations)
    'Waylo Otobus Isletmesi': 'Waylo Otobüs İşletmesi',
    'Waylo Ucus Satis': 'Waylo Uçuş Satış',
}
CAR_ORG_NAME = 'Waylo Filo Kiralama'  # the org that owns the three legacy branches
# old name -> (new branded name, plain Turkish address base). car_rental_db.branches: the name carries the company brand,
# the address stays '<plain Turkish name> Gelen Yolcu Salonu' (never the brand). Both the ASCII and the plain Turkish
# old names are accepted, so any older database converges and a second run changes nothing.
CAR_BRANCHES = {
    'Istanbul Havalimani': ('Waylo Filo İstanbul Havalimanı (IST)', 'İstanbul Havalimanı'),
    'İstanbul Havalimanı': ('Waylo Filo İstanbul Havalimanı (IST)', 'İstanbul Havalimanı'),
    'Sabiha Gokcen': ('Waylo Filo Sabiha Gökçen Havalimanı (SAW)', 'Sabiha Gökçen Havalimanı'),
    'Sabiha Gökçen Havalimanı': ('Waylo Filo Sabiha Gökçen Havalimanı (SAW)', 'Sabiha Gökçen Havalimanı'),
    'Antalya Havalimani': ('Waylo Filo Antalya Havalimanı (AYT)', 'Antalya Havalimanı'),
    'Antalya Havalimanı': ('Waylo Filo Antalya Havalimanı (AYT)', 'Antalya Havalimanı'),
}
REAL_BRANDS = ('Turkish Airlines', 'Pegasus Airlines', 'AnadoluJet')  # one-off flights only (schedule_id is null)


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
        with urllib.request.urlopen(urllib.request.Request(BASE + path, data=data, method=method, headers=h), timeout=30) as r:
            b = r.read()
            return r.status, json.loads(b) if b else {}
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read())
        except ValueError:
            return e.code, {}


def q(s):
    return s.replace("'", "''")


def psql(db, sql):
    return org_cleanup.psql_strict(db, sql)


def login():
    email = env('SEED_ADMIN_EMAIL') or env('WAYLO_BOOTSTRAP_ADMIN_EMAIL')
    pw = env('SEED_ADMIN_PASSWORD') or env('WAYLO_BOOTSTRAP_ADMIN_PASSWORD')
    if not (email and pw):
        sys.exit('HATA: admin bilgisi gerekli (WAYLO_BOOTSTRAP_ADMIN_EMAIL/PASSWORD)')
    s, b = call('POST', '/api/auth/login', {'email': email, 'password': pw})
    if s != 200:
        sys.exit(f'HATA: admin girisi basarisiz ({s})')
    return b['data']['token']


def fix_bus_terminals(admin):
    s, b = call('GET', '/api/admin/bus-terminals', token=admin)
    if s != 200:
        print(f'  [FAIL:{s}] bus terminals could not be listed')
        return
    items = b.get('data') or []
    have = {(t['city'], t['name']) for t in items}
    n = 0
    for t in items:
        new = BUS_TERMINALS.get((t['city'], t['name']))
        if not new:
            continue
        if new in have:
            print(f'  [SKIP] terminal {t["city"]} / {t["name"]}: {new[1]} already exists, left as is')
            continue
        s, _ = call('PUT', f'/api/admin/bus-terminals/{t["id"]}',
                    {'city': new[0], 'name': new[1], 'active': t.get('active', True)}, admin)
        if s == 200:
            have.add(new)
            n += 1
            print(f'  [OK] terminal {t["city"]} / {t["name"]} -> {new[0]} / {new[1]}')
        else:
            print(f'  [FAIL:{s}] terminal {t["name"]}')
    print(f'bus terminals: {n} renamed')


def fix_organizations():
    n = 0
    for old, new in ORGANIZATIONS.items():
        if not psql('auth_db', f"SELECT 1 FROM organizations WHERE name = '{q(old)}' LIMIT 1"):
            continue
        if psql('auth_db', f"SELECT 1 FROM organizations WHERE name = '{q(new)}' LIMIT 1"):
            print(f'  [SKIP] organization {old}: {new} already exists, left as is')
            continue
        psql('auth_db', f"UPDATE organizations SET name = '{q(new)}', updated_at = now() WHERE name = '{q(old)}'")
        n += 1
        print(f'  [OK] organization {old} -> {new}')
    print(f'organizations: {n} renamed')


def fix_car_branches():
    org = psql('auth_db', f"SELECT id FROM organizations WHERE name IN ('{q(CAR_ORG_NAME)}') LIMIT 1")
    n = 0
    if org:
        for old, (new, plain) in CAR_BRANCHES.items():
            if not psql('car_rental_db', f"SELECT 1 FROM branches WHERE name = '{q(old)}' AND organization_id = '{org}'"):
                continue
            psql('car_rental_db',
                 f"UPDATE branches SET name = '{q(new)}', updated_at = now(), "
                 f"address = CASE WHEN address = '{q(old)} Gelen Yolcu Salonu' THEN '{q(plain)} Gelen Yolcu Salonu' ELSE address END "
                 f"WHERE name = '{q(old)}' AND organization_id = '{org}'")
            n += 1
            print(f'  [OK] car branch {old} -> {new}')
    print(f'car branches: {n} renamed')


def fix_junk_terminals():
    before = psql('bus_db', "SELECT count(*) FROM terminals WHERE city ~ '^[TS][ABC][0-9a-f]{6}$' AND name = city || ' Otogar'")
    org_cleanup.purge_junk_bus_terminals()
    after = psql('bus_db', "SELECT count(*) FROM terminals WHERE city ~ '^[TS][ABC][0-9a-f]{6}$' AND name = city || ' Otogar'")
    print(f'junk test terminals: {before} before, {after} after (those still used by a trip of a real terminal are kept)')


def references(numbers, ids):
    """Flight numbers / ids that any booking-side table still references (holds, order items, check-ins, package bookings)."""
    used = set()
    n = ','.join("'" + q(x) + "'" for x in numbers)
    i = ','.join("'" + x + "'" for x in ids)
    for db, sql in (('flight_seat_inventory_db', f'SELECT DISTINCT flight_number FROM seat_holds WHERE flight_number IN ({n})'),
                    ('package_booking_db', f'SELECT DISTINCT flight_number FROM order_items WHERE flight_number IN ({n})'),
                    ('checkin_db', f'SELECT DISTINCT flight_number FROM checkins WHERE flight_number IN ({n})')):
        used.update(psql(db, sql).split())
    for fid in psql('package_booking_db', f'SELECT DISTINCT flight_id FROM package_bookings WHERE flight_id IN ({i})').split():
        used.add(fid)
    return used


def fix_flights(admin):
    brands = ','.join("'" + q(b) + "'" for b in REAL_BRANDS)
    rows = [r.split('|') for r in psql('flight_db', "SELECT id, flight_number, status, airline FROM flights "
                                       f"WHERE schedule_id IS NULL AND airline IN ({brands}) ORDER BY flight_number").splitlines()]
    if not rows:
        print('real-brand flights: none left')
        return
    used = references([r[1] for r in rows], [r[0] for r in rows])
    cancelled = deleted = kept = 0
    for fid, no, status, airline in rows:
        if status != 'CANCELLED':
            s, _ = call('POST', f'/api/flights/{fid}/cancel', None, admin)
            if s != 200:
                print(f'  [FAIL:{s}] cancel {no} ({airline})')
                continue
            cancelled += 1
            print(f'  [OK] flight {no} ({airline}) cancelled')
        if no in used or fid in used:
            kept += 1
            print(f'  [KEEP] flight {no} is referenced by a hold, order, check-in or package booking, stays cancelled')
            continue
        s, _ = call('DELETE', f'/api/flights/{fid}', None, admin)
        if s == 204:
            deleted += 1
            print(f'  [OK] flight {no} ({airline}) deleted')
        else:
            print(f'  [FAIL:{s}] delete {no}')
    print(f'real-brand flights: {cancelled} cancelled, {deleted} deleted, {kept} kept (referenced)')


def main():
    admin = login()
    fix_bus_terminals(admin)
    fix_organizations()
    fix_car_branches()
    fix_junk_terminals()
    fix_flights(admin)


main()
