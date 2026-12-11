#!/usr/bin/env python3
"""Seed demo bank accounts for the seed organisations (IYZICO-CONTRACT 2.2 and 2.7, D108 follow-up), so that every
demo seller can be paid in iyzico mode once seed-payout-profiles.py has created its sub-merchant.

Why: in iyzico mode a basket item whose seller has no ACTIVE payout account ends in 409 SUPPLIER_NOT_PAYABLE ("Bu
ürünün satıcısı ödeme almaya henüz hazır değil"). On 11.12 only "Waylo Demo Hotels" had one, so a phone test with a
flight, a bus or a car could not be paid.

How (public partner and admin APIs only, like the other seed scripts): log in as each seed owner account (the e-mails
the seed scripts create, passwords from .env), and for every ACTIVE organisation it owns without a VERIFIED bank
account: PUT a demo IBAN (valid TR check digits, bank code 00061, never a real account) with the organisation name as
the holder, then verify it as admin. Accounts that do not exist or cannot log in are skipped. Idempotent.
Then run scripts/seed-payout-profiles.py (or pass --payout) to create the provider sub-merchants.

Credentials come from the environment or .env (never printed); no IBAN is printed.
Usage: python3 scripts/seed-bank-accounts.py [--payout] [--dry-run]
"""
import argparse
import json
import os
import pathlib
import subprocess
import sys
import urllib.error
import urllib.request
import uuid

BASE = os.environ.get('SEED_BASE', 'http://localhost:8080')
ROOT = pathlib.Path(__file__).resolve().parent.parent

# (e-mail, password key in .env): the owner accounts created by the seed scripts.
OWNERS = [
    ('seed-otel@waylo.test', 'SEED_HOTEL_PARTNER_PASSWORD'),
    *[(f'seed-otel-{t}@waylo.test', 'SEED_HOTEL_NETWORK_PASSWORD')
      for t in ('gumuscinar', 'altinmarti', 'sabahyeli', 'tuzkalesi', 'kuskonmaz')],
    ('seed-filo@waylo.test', 'SEED_CAR_PARTNER_PASSWORD'),
    *[(f'seed-arac-{t}@waylo.test', 'SEED_CAR_PARTNER_PASSWORD') for t in ('pusula', 'lacivert', 'bereket')],
    ('seed-otobus@waylo.test', 'SEED_BUS_PARTNER_PASSWORD'),
    *[(f'seed-otobus-{t}@waylo.test', 'SEED_BUS_PARTNER_PASSWORD') for t in ('kuzey', 'mavihat', 'ege', 'akdeniz')],
]
OWNER_ROLE = 'ORGANIZATION_OWNER'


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


def demo_iban():
    """Valid TR IBAN (mod-97 check digits) with bank code 00061 and random digits: a demo number, not a real account."""
    bban = '00061' + ''.join(str(int(c, 16) % 10) for c in uuid.uuid4().hex[:16]) + '0'
    return f'TR{98 - int(bban + "292700") % 97:02d}{bban}'


def login(email, pw):
    s, b = call('POST', '/api/auth/login', {'email': email, 'password': pw})
    return (b.get('data') or {}).get('token') if s == 200 else None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--payout', action='store_true', help='run seed-payout-profiles.py afterwards')
    ap.add_argument('--dry-run', action='store_true')
    a = ap.parse_args()
    admin = login(env('SEED_ADMIN_EMAIL') or env('WAYLO_BOOTSTRAP_ADMIN_EMAIL'),
                  env('SEED_ADMIN_PASSWORD') or env('WAYLO_BOOTSTRAP_ADMIN_PASSWORD'))
    if not admin:
        sys.exit('HATA: admin girişi yapılamadı (SEED_ADMIN_* / WAYLO_BOOTSTRAP_ADMIN_*)')
    added = verified = kept = 0
    for email, key in OWNERS:
        pw = env(key)
        token = login(email, pw) if pw else None
        if not token:
            print(f'  - {email}: giriş yok, atlandı')
            continue
        mine = call('GET', '/api/me/memberships', token=token)[1].get('data') or []
        for m in mine:
            roles = {r.get('role') for r in (m.get('roles') or [])}
            if m.get('organizationStatus') != 'ACTIVE' or m.get('status') != 'ACTIVE' or OWNER_ROLE not in roles:
                continue
            org, name = m['organizationId'], m.get('organizationName') or ''
            base = f'/api/partner/organizations/{org}/bank-account'
            s, b = call('GET', base, token=token)
            acct = b.get('data') if s == 200 else None
            if acct and acct.get('status') == 'VERIFIED':
                kept += 1
                print(f'  = {name}: onaylı banka hesabı var')
                continue
            if a.dry_run:
                print(f'  ~ {name}: demo banka hesabı eklenecek')
                continue
            if not acct or acct.get('status') != 'PENDING_VERIFICATION':
                s, b = call('PUT', base, {'accountHolderName': name, 'iban': demo_iban()}, token)
                if s != 200:
                    print(f'  ! {name}: banka hesabı kaydedilemedi ({s} {b.get("error", "")})')
                    continue
                acct = b.get('data') or {}
                added += 1
            s, b = call('POST', f"/api/admin/bank-accounts/{acct.get('id')}/verify", {}, admin)
            if s == 200:
                verified += 1
                print(f'  + {name}: demo banka hesabı onaylandı')
            else:
                print(f'  ! {name}: onaylanamadı ({s} {b.get("error", "")})')
    print(f'Bitti: {added} eklendi, {verified} onaylandı, {kept} zaten onaylıydı')
    if a.payout and not a.dry_run:
        sys.exit(subprocess.run([sys.executable, str(ROOT / 'scripts' / 'seed-payout-profiles.py')]).returncode)


main()
