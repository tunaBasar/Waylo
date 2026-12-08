#!/usr/bin/env python3
"""Idempotent dev/demo tax rate seed (TAX-ADMIN-CONTRACT.md section 3), HOTEL only, through the admin API.

  python3 scripts/seed-tax-rates.py [--dry-run]

Rows (global scope), each created only when no row with the same vertical, tax type and start exists:
  KDV                0.10 from 2026-01-01  "KDV Kanunu (II) sayılı liste, konaklama %10"
  KONAKLAMA_VERGISI  0.01 from 2026-05-01  "11263 sayılı CK, RG 01.05.2026" (first row of its type: past start allowed)
  KONAKLAMA_VERGISI  0.02 from 2027-01-01  "İndirim 31.12.2026'da bitiyor; uzatılırsa düzeltin"
Credentials: SEED_ADMIN_* or WAYLO_BOOTSTRAP_ADMIN_* from the environment or .env. SEED_BASE (default http://localhost:8080).
"""
import json
import os
import pathlib
import sys
import urllib.error
import urllib.request

BASE = os.environ.get('SEED_BASE', 'http://localhost:8080')
ROOT = pathlib.Path(__file__).resolve().parent.parent
DRY = '--dry-run' in sys.argv

ROWS = [
    ('KDV', 0.10, '2026-01-01', 'KDV Kanunu (II) sayılı liste, konaklama %10'),
    ('KONAKLAMA_VERGISI', 0.01, '2026-05-01', '11263 sayılı CK, RG 01.05.2026'),
    ('KONAKLAMA_VERGISI', 0.02, '2027-01-01', "İndirim 31.12.2026'da bitiyor; uzatılırsa düzeltin"),
]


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


def existing(rows, tax_type, day):
    return any(r.get('vertical') == 'HOTEL' and r.get('taxType') == tax_type and r.get('scopeOrgId') is None
               and str(r.get('validFrom', ''))[:10] == day for r in rows)


def main():
    email = env('SEED_ADMIN_EMAIL') or env('WAYLO_BOOTSTRAP_ADMIN_EMAIL')
    pw = env('SEED_ADMIN_PASSWORD') or env('WAYLO_BOOTSTRAP_ADMIN_PASSWORD')
    if not email or not pw:
        sys.exit('HATA: admin bilgisi gerekli (SEED_ADMIN_* veya WAYLO_BOOTSTRAP_ADMIN_*)')
    s, b = call('POST', '/api/auth/login', {'email': email, 'password': pw})
    if s != 200:
        sys.exit(f'HATA: admin girişi başarısız ({s})')
    token = b['data']['token']
    s, b = call('GET', '/api/admin/tax-rates', token=token)
    if s != 200:
        sys.exit(f'HATA [{s}] GET /api/admin/tax-rates')
    rows = b.get('data', b) if isinstance(b, dict) else b
    rows = rows if isinstance(rows, list) else []
    for tax_type, rate, day, note in ROWS:
        label = f'{tax_type} {rate} {day}'
        if existing(rows, tax_type, day):
            print(f'var: {label}')
            continue
        if DRY:
            print(f'eklenecek: {label}')
            continue
        s, b = call('POST', '/api/admin/tax-rates', {'vertical': 'HOTEL', 'taxType': tax_type, 'rate': rate, 'inclusive': True,
                                                      'validFrom': f'{day}T00:00:00', 'note': note}, token)
        if s not in (200, 201):
            sys.exit(f'HATA [{s}] {label} {str(b)[:200]}')
        print(f'eklendi: {label}')


if __name__ == '__main__':
    main()
