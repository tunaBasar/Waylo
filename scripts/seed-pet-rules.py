#!/usr/bin/env python3
"""D143 demo pet rules: seed-pet-rules.py [--dry] [--hours]

--hours also runs ox's D149 arrival-facts seed (seed-demo.ensure_arrival_facts, 14.00/12.00 only when empty) on the same hotels.

Demo owners only, through the partner API, never in the database. Idempotent: a hotel or company that already states a
rule is left alone, so an owner's own values are never overwritten.
  hotels : about a third accept (kinds, weight limit, a fee per night or free, the rooms), a few say clearly no ("Yok"),
           the rest stays unstated on purpose (the guest then reads "Kuralı otele sorun").
  bus    : Kuzey Yıldızı Turizm, Mavi Hat Seyahat get a rule text.
  car    : Pusula Araç Kiralama, Lacivert Rent Filo get a rule text.
Prints per hotel what it now says. Credentials as in the other seeds (.env, never printed).
"""
import hashlib
import importlib.util
import os
import pathlib
import sys

HERE = pathlib.Path(__file__).resolve().parent
_spec = importlib.util.spec_from_file_location('seed_demo', HERE / 'seed-demo.py')
sd = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(sd)
# a worktree has no .env: SEED_ROOT points at the checkout that has it
sd.ROOT = pathlib.Path(os.environ.get('SEED_ROOT') or sd.ROOT)

DRY = '--dry' in sys.argv
HOURS = '--hours' in sys.argv
NETWORK_TAGS = ('gumuscinar', 'altinmarti', 'sabahyeli', 'tuzkalesi', 'kuskonmaz')

ACCEPT = [  # kinds, maxKg, feePerNight (0 = free), rooms
    ('Köpek, kedi', 10, 350, 'Bahçe katındaki standart odalar'),
    ('Köpek', 15, 500, 'Zemin kat odaları'),
    ('Kedi, küçük köpek', 8, 0, 'Tüm oda tipleri'),
    ('Köpek, kedi', 25, 750, 'Bahçeli aile odaları'),
    ('Küçük köpek, kedi', 5, 250, 'Standart odalar'),
]
BUS = {
    'seed-otobus-kuzey@waylo.test': ('Kuzey Yıldızı Turizm', 'Küçük evcil hayvanlar kapalı taşıma kabında ve kucakta kabul edilir, ücret alınmaz. Büyük köpekler alınmaz. Rehber köpek her zaman ücretsizdir.'),
    'seed-otobus-mavihat@waylo.test': ('Mavi Hat Seyahat', 'Evcil hayvan yolcu bölümüne alınmaz, kafeste bagaj bölümünde taşınmaz. Rehber köpek ücretsiz kabul edilir.'),
}
CAR = {
    'seed-arac-pusula@waylo.test': ('Pusula Araç Kiralama', 'Evcil hayvan taşıma kabında veya koltuk örtüsüyle kabul edilir. Araç tüylü iade edilirse 750 TL temizlik ücreti alınır.'),
    'seed-arac-lacivert@waylo.test': ('Lacivert Rent Filo', 'Evcil hayvanla kiralama serbesttir, ek ücret yoktur. Aracı temiz teslim etmeniz yeterlidir.'),
}


def bucket(name):
    return int(hashlib.sha256(name.encode()).hexdigest(), 16)


NO = {'maxKg': None, 'kinds': 'Yok', 'feePerNight': None, 'rooms': None}
# the persona cities (z7: Antalya, Bodrum/Muğla, İzmir) get a fixed mix so every one has a yes, a no and an unstated one
FIXED = {
    'Kaleiçi Hıdırlık Konağı': {'maxKg': 15, 'kinds': 'Köpek, kedi', 'feePerNight': 400, 'rooms': 'Avlulu zemin kat odaları'},
    'Waylo Boutique Antalya': NO,
    'Bitez Yelken Otel': {'maxKg': 20, 'kinds': 'Köpek, kedi', 'feePerNight': 500, 'rooms': 'Bahçeli odalar'},
    'Waylo Resort Bodrum': NO,
    'Altın Martı İçmeler': {'maxKg': 12, 'kinds': 'Köpek', 'feePerNight': 0, 'rooms': 'Zemin kat aile odaları'},
    'Waylo Kordon İzmir': {'maxKg': 8, 'kinds': 'Kedi, küçük köpek', 'feePerNight': 300, 'rooms': 'Standart odalar'},
    'Gümüş Çınar Alsancak': {'maxKg': 25, 'kinds': 'Köpek, kedi', 'feePerNight': 0, 'rooms': 'Tüm oda tipleri'},
    'Gümüş Çınar Konak': NO,
}


def plan_for(name):
    """Stable per hotel name: 0-2 accept (a third), 3 says no (a few), the rest unstated."""
    if name in FIXED:
        return FIXED[name]
    b = bucket(name)
    k = b % 9
    if k < 3:
        kinds, kg, fee, rooms = ACCEPT[(b // 9) % len(ACCEPT)]
        return {'maxKg': kg, 'kinds': kinds, 'feePerNight': fee, 'rooms': rooms}
    if k == 3:
        return NO
    return None


def says(rule):
    if not rule or not any(rule.get(k) is not None for k in ('maxKg', 'kinds', 'feePerNight', 'rooms')):
        return 'belirtilmedi (Kuralı otele sorun)'
    if (rule.get('kinds') or '').strip().lower().startswith('yok'):
        return 'evcil hayvan kabul edilmez'
    fee = rule.get('feePerNight')
    fee_text = 'ücretsiz' if fee is not None and float(fee) == 0 else (f'gecelik {float(fee):.0f} TL otelde' if fee is not None else 'ücret belirtilmedi')
    return f"{rule.get('kinds')}, en fazla {rule.get('maxKg')} kg, {fee_text}, {rule.get('rooms') or 'oda belirtilmedi'}"


def hotels_of(partner):
    mine = sd.call('GET', '/api/me/memberships', token=partner)[1].get('data') or []
    out = []
    for m in mine:
        if (m.get('businessType') or 'HOTEL') != 'HOTEL':
            continue
        out += sd.as_list(sd.call('GET', f"/api/hotels?organizationId={m['organizationId']}", token=partner)[1].get('data'))
    return out


def seed_hotel(h, partner, report):
    hid = h['id']
    s, b = sd.call('GET', f'/api/hotels/{hid}/pet-rule', token=partner)
    cur = ((b or {}).get('data') or {}) if s == 200 else None
    if cur is None:
        report.append((h.get('city'), h['name'], 'okunamadı'))
        return
    stated = any(cur.get(k) is not None for k in ('maxKg', 'kinds', 'feePerNight', 'rooms'))
    want = plan_for(h['name'])
    if not stated and want and not DRY:
        s, b = sd.call('PUT', f'/api/hotels/{hid}/pet-rule', want, partner)
        if s == 200:
            cur = (b or {}).get('data') or want
    elif not stated and want:
        cur = want
    report.append((h.get('city'), h['name'], says(cur)))
    if (cur.get('kinds') or '').strip().lower().startswith('yok') and not DRY:
        drop_pet_amenity(hid, partner)


def drop_pet_amenity(hid, partner):
    """o3: a hotel that says no pets must not carry the amenity 'pets_allowed' (filter, card and page tell one truth)."""
    s, b = sd.call('GET', f'/api/hotels/{hid}/amenities?includeInactive=true', token=partner)
    a = (b or {}).get('data') or {}
    codes = a.get('hotelCodes') or []
    if s != 200 or 'pets_allowed' not in codes:
        return
    acc = a.get('access') or {}
    body = {'hotelCodes': [c for c in codes if c != 'pets_allowed'],
            'roomTypes': [{'roomTypeId': r['roomTypeId'], 'codes': r.get('codes') or []} for r in (a.get('roomTypes') or [])],
            'accessibleRooms': acc.get('accessibleRooms'), 'narrowestDoorCm': acc.get('narrowestDoorCm'), 'entranceSteps': acc.get('entranceSteps')}
    s, _ = sd.call('PUT', f'/api/hotels/{hid}/amenities', body, partner)
    print(f"  [{'OK' if s == 200 else s}] evcil hayvan olanağı kaldırıldı: {hid}")


def seed_company(email, pw, kind, name, text):
    tok = sd.login(email, pw)
    if not tok:
        print(f'  [--] {name}: giriş yok (seed çalışmamış olabilir)')
        return
    mine = sd.call('GET', '/api/me/memberships', token=tok)[1].get('data') or []
    org = next((m.get('organizationId') for m in mine if m.get('organizationName') == name), None)
    if not org:
        print(f'  [--] {name}: organizasyon yok')
        return
    if kind == 'bus':
        path = f'/api/bus-partner/organizations/{org}/settings'
        s, b = sd.call('GET', path, token=tok)
        cur = (b or {}).get('data') or {}
        if s != 200 or cur.get('petRule'):
            print(f"  [OK] {name}: {cur.get('petRule') or 'okunamadı'} (değişmedi)")
            return
        body = {'allowMixedGenderNeighbours': bool(cur.get('allowMixedGenderNeighbours')), 'address': None, 'petRule': text}
    else:
        path = f'/api/partner/organizations/{org}/car-pet-rule'
        s, b = sd.call('GET', path, token=tok)
        cur = (b or {}).get('data') or {}
        if s != 200 or cur.get('petRule'):
            print(f"  [OK] {name}: {cur.get('petRule') or 'okunamadı'} (değişmedi)")
            return
        body = {'petRule': text}
    if DRY:
        print(f'  [dry] {name}: {text}')
        return
    s, _ = sd.call('PUT', path, body, tok)
    print(f"  [{'OK' if s == 200 else s}] {name}: {text}")


def main():
    report = []
    partners = [(sd.env('SEED_HOTEL_PARTNER_EMAIL') or 'seed-otel@waylo.test', sd.env('SEED_HOTEL_PARTNER_PASSWORD'))]
    net_pw = sd.env('SEED_HOTEL_NETWORK_PASSWORD')
    if net_pw:
        partners += [(f'seed-otel-{t}@waylo.test', net_pw) for t in NETWORK_TAGS]
    for e, p in partners:
        tok = sd.login(e, p)
        if not tok:
            continue
        for h in hotels_of(tok):
            if HOURS and not DRY:
                sd.ensure_arrival_facts(h['id'], tok)
            seed_hotel(h, tok, report)
    print('hotels:')
    for city, name, text in sorted(report, key=lambda r: ((r[0] or ''), r[1])):
        print(f'  {city}: {name}: {text}')
    print('bus:')
    bus_pw = sd.env('SEED_BUS_PARTNER_PASSWORD')
    for e, (name, text) in BUS.items():
        if bus_pw:
            seed_company(e, bus_pw, 'bus', name, text)
    print('car:')
    car_pw = sd.env('SEED_CAR_PARTNER_PASSWORD')
    for e, (name, text) in CAR.items():
        if car_pw:
            seed_company(e, car_pw, 'car', name, text)


if __name__ == '__main__':
    main()
