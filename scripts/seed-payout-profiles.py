#!/usr/bin/env python3
"""Seed "Ödeme alma bilgileri" (IYZICO-CONTRACT.md 2.7): for every ACTIVE organisation and the flight seller
(FLIGHT_SELLER_ORGANIZATION_ID), an admin-written payout profile with demo data (valid-checksum demo TCKN and VKN),
then approved, which creates the provider sub-merchant (TEST: TEST-SUBMERCHANT-<org>, IYZICO: a real sandbox one).

Admin APIs only: PUT /api/admin/organizations/{id}/payout-profile (lands SUBMITTED), POST
/api/admin/payout-profiles/{id}/approve. The legal title is the holder name of the organisation's VERIFIED bank account
(2.2 requires them to be equal); an organisation without a verified bank account is skipped and listed (its owner adds
an IBAN first, an admin verifies it, then this script runs again). Idempotent: ACTIVE profiles are left alone,
SYNC_FAILED ones are retried. --dry-run only prints the plan.

Credentials come from the environment or .env (never printed): SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD (fallback
WAYLO_BOOTSTRAP_ADMIN_*). No identity number, tax number or IBAN is ever printed.
"""
import argparse
import json
import os
import pathlib
import re
import sys
import urllib.error
import urllib.request

BASE = os.environ.get('SEED_BASE', 'http://localhost:8080')
ROOT = pathlib.Path(__file__).resolve().parent.parent
COMPANY = re.compile(r'(LTD|A\.?\s?Ş|ŞTİ|STI|TİC|ANONİM|LİMİTED)', re.IGNORECASE)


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


def tckn(seed):
    """A valid-checksum demo TCKN derived from a number (never a real person's: starts with 9 and is synthetic)."""
    d = [9] + [int(c) for c in f'{seed % 10 ** 8:08d}']
    d.append(((d[0] + d[2] + d[4] + d[6] + d[8]) * 7 - (d[1] + d[3] + d[5] + d[7])) % 10)
    d.append(sum(d) % 10)
    return ''.join(map(str, d))


def vkn(seed):
    """A valid-checksum demo VKN (GİB algorithm on the 10th digit)."""
    base = f'{seed % 10 ** 9:09d}'
    s = 0
    for i, c in enumerate(base):
        t = (int(c) + 9 - i) % 10
        v = (t * 2 ** (9 - i)) % 9
        if t and not v:
            v = 9
        s += v
    return base + str((10 - s % 10) % 10)


def profile_body(org_id, holder, platform):
    seed = int(org_id.replace('-', '')[:12], 16)
    company = bool(COMPANY.search(holder))
    parts = holder.split()
    first, last = (' '.join(parts[:-1]), parts[-1]) if len(parts) > 1 else (holder, holder)
    body = {
        'legalForm': 'LIMITED_OR_JOINT_STOCK_COMPANY' if company else 'PERSONAL',
        'legalTitle': holder,
        'contactFirstName': 'Yetkili' if company else first,
        'contactLastName': 'Kişi' if company else last,
        'identityNumber': tckn(seed),
        'address': 'Demo Mah. Örnek Cad. No 1 Kat 2',
        'city': 'İstanbul',
        'email': f'finans+{org_id[:8]}@waylo.test',
        'gsmNumber': '+90532' + f'{seed % 10 ** 7:07d}',
        'withholdingStatus': 'EXEMPT' if platform else 'WITHHOLD',
        'exemptionReason': 'Waylo platform organizasyonu' if platform else None,
    }
    if company:
        body['taxOffice'] = 'Kadıköy'
        body['taxNumber'] = vkn(seed)
    return body


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--dry-run', action='store_true')
    args = ap.parse_args()
    email = env('SEED_ADMIN_EMAIL') or env('WAYLO_BOOTSTRAP_ADMIN_EMAIL')
    pw = env('SEED_ADMIN_PASSWORD') or env('WAYLO_BOOTSTRAP_ADMIN_PASSWORD')
    if not (email and pw):
        sys.exit('HATA: SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD gerekli')
    s, b = call('POST', '/api/auth/login', {'email': email, 'password': pw})
    if s != 200:
        sys.exit(f'HATA: admin girişi başarısız ({s})')
    admin = b['data']['token']

    s, b = call('GET', '/api/admin/organizations?status=ACTIVE&size=500', token=admin)
    if s != 200:
        sys.exit(f'HATA: organizasyon listesi alınamadı ({s})')
    orgs = {o['id']: o.get('name', '') for o in b.get('data') or []}
    seller = env('FLIGHT_SELLER_ORGANIZATION_ID')
    if seller:
        orgs.setdefault(seller, 'Waylo Uçuş Satış')

    holders = {}
    for status in ('VERIFIED',):
        s, b = call('GET', f'/api/admin/bank-accounts?status={status}&size=100', token=admin)
        for a in (b.get('data') or []) if s == 200 else []:
            holders[a['organizationId']] = a['accountHolderName']

    done, skipped, failed = 0, [], []
    for org_id, name in sorted(orgs.items(), key=lambda x: x[1]):
        s, existing = call('GET', f'/api/admin/organizations/{org_id}/payout-profile', token=admin)
        current = (existing.get('data') or {}) if s == 200 else {}
        if current.get('status') == 'ACTIVE':
            print(f'  = {name}: zaten etkin')
            done += 1
            continue
        holder = holders.get(org_id)
        if not holder:
            skipped.append(name)
            print(f'  - {name}: onaylı banka hesabı yok, atlandı')
            continue
        platform = org_id == seller
        if args.dry_run:
            print(f'  ~ {name}: profil yazılır ve onaylanır ({profile_body(org_id, holder, platform)["legalForm"]})')
            continue
        if current.get('status') != 'SYNC_FAILED':
            s, b = call('PUT', f'/api/admin/organizations/{org_id}/payout-profile', profile_body(org_id, holder, platform), admin)
            if s != 200:
                failed.append(name)
                print(f'  ! {name}: profil kaydedilemedi ({s} {b.get("error")})')
                continue
            current = b['data']
        s, b = call('POST', f'/api/admin/payout-profiles/{current["id"]}/approve', token=admin)
        result = (b.get('data') or {}) if s == 200 else {}
        if result.get('status') == 'ACTIVE':
            done += 1
            print(f'  + {name}: etkin')
        else:
            failed.append(name)
            print(f'  ! {name}: onaylanamadı ({s} {result.get("lastSyncError") or b.get("error")})')
    print(f'Bitti: {done} etkin, {len(skipped)} atlandı, {len(failed)} hatalı')
    sys.exit(1 if failed else 0)


if __name__ == '__main__':
    main()
