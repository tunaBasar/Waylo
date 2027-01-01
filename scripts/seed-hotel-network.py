#!/usr/bin/env python3
"""Seed a realistic demo HOTEL network (SEARCH-DISCOVERY-CONTRACT sec. 29, D62): five invented hotel companies (two small
chains whose hotels share the brand in the name, three companies of independent hotels), 45 hotels in the towns students
search for, 2 to 4 room types and 1 to 3 rate plans per hotel, 2026 TRY prices by region, stars and season, 150 days of
inventory and rates, Turizm Isletmesi Belgesi (D55) approved by the admin, a publication request approved by the admin,
and licensed Commons photos from scripts/demo-media/hotels/manifest.json (read at run time).

  python3 scripts/seed-hotel-network.py [--dry-run] [--only <company tag>] [--no-photos]

Uses the public partner and admin APIs only (never SQL for hotel data; the one psql call is the existing
"mark the new partner user email-verified" step of the other seeds). Idempotent: companies and hotels are found by name,
everything else by code or name, so a second run prints only "skip" lines and changes nothing. It only touches the
organisations of its own five partner accounts and the hotels in them by exact name; it never touches other hotels, and
it never touches the archive organisation or ARCHIVED hotels.

Credentials come from the environment or .env (never printed):
  SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD   (fallback WAYLO_BOOTSTRAP_ADMIN_*)
  SEED_HOTEL_NETWORK_PASSWORD              (generated into .env when missing; shared by the five partner accounts
                                            seed-otel-<tag>@waylo.test)
Other: SEED_BASE (http://localhost:8080), SEED_HOTEL_NETWORK_DAYS (150, 120..730), SEED_HOTEL_COMMISSION (0.1000).
--dry-run needs no running service: it prints the plan (companies, hotels, plans, price examples, photo plan).
"""
import argparse
import datetime
import hashlib
import importlib.util
import json
import os
import pathlib
import sys
import urllib.error
import urllib.request
import zlib

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(HERE))
import hotel_documents  # noqa: E402
import demo_tax  # noqa: E402

_spec = importlib.util.spec_from_file_location('seed_demo', HERE / 'seed-demo.py')
sd = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(sd)

TZ = sd.TZ
DAYS = max(120, min(int(os.environ.get('SEED_HOTEL_NETWORK_DAYS', '150')), 730))
COMMISSION = float(os.environ.get('SEED_HOTEL_COMMISSION', '0.1000'))
MEDIA_DIR = ROOT / 'scripts' / 'demo-media' / 'hotels'
COUNTRY = 'Turkey'

# ---------------------------------------------------------------------------------------------------------------------
# Data. Invented companies and names: checked with web searches for real hotel brands (see the report of the task).
# ---------------------------------------------------------------------------------------------------------------------
COMPANIES = [
    {'tag': 'gumuscinar', 'name': 'Gümüş Çınar Otelleri', 'kind': 'zincir'},
    {'tag': 'altinmarti', 'name': 'Altın Martı Otelleri', 'kind': 'zincir'},
    {'tag': 'sabahyeli', 'name': 'Sabah Yeli Turizm', 'kind': 'bağımsız'},
    {'tag': 'tuzkalesi', 'name': 'Tuz Kalesi Otelcilik', 'kind': 'bağımsız'},
    {'tag': 'kuskonmaz', 'name': 'Kuşkonmaz Konukevleri', 'kind': 'bağımsız'},
]

BOGAZ, DENIZ, VADI, GOL = 'Boğaz manzaralı oda', 'Deniz manzaralı oda', 'Vadi manzaralı oda', 'Göl manzaralı oda'


def H(company, name, city, address, lat, lon, stars, tier, meal, plans, region, desc,
      view=None, summer=False, soldout=False, plate='34'):
    return {'company': company, 'name': name, 'city': city, 'address': address, 'lat': lat, 'lon': lon, 'stars': stars,
            'tier': tier, 'meal': meal, 'plans': plans, 'region': region, 'desc': desc, 'view': view,
            'summer': summer, 'soldout': soldout, 'plate': plate}


C1, C2, C3, C4, C5 = (c['tag'] for c in COMPANIES)
HOTELS = [
    # ---- Gümüş Çınar Otelleri: city business hotels (11)
    H(C1, 'Gümüş Çınar Şişli', 'İstanbul', 'Halaskargazi Caddesi No: 214, Harbiye, Şişli', 41.0484, 28.9890, 4, 0.35,
      'BREAKFAST', 2, 'istanbul', 'Nişantaşı ve Harbiye çevresinde, metroya beş dakika yürüyüş mesafesinde iş ve alışveriş oteli.'),
    H(C1, 'Gümüş Çınar Beşiktaş', 'İstanbul', 'Barbaros Bulvarı No: 87, Beşiktaş', 41.0431, 29.0092, 4, 0.80,
      'BREAKFAST', 3, 'istanbul', 'Boğaz kıyısındaki Beşiktaş meydanına yakın, üst katlarında Boğaz manzaralı odaları olan şehir oteli.',
      view=BOGAZ, soldout=True),
    H(C1, 'Gümüş Çınar Kadıköy', 'İstanbul', 'Moda Caddesi No: 120, Caferağa, Kadıköy', 40.9868, 29.0262, 3, 0.30,
      'BREAKFAST', 2, 'istanbul', 'Moda sahiline ve Kadıköy çarşısına yürüyerek ulaşılan, kafelerin arasında sakin bir otel.'),
    H(C1, 'Gümüş Çınar Havalimanı', 'İstanbul', 'Tayakadın Mahallesi, Terminal Yolu No: 5, Arnavutköy', 41.2640, 28.7390, 3, 0.10,
      'ROOM_ONLY', 1, 'istanbul', 'İstanbul Havalimanı terminaline on dakika uzaklıkta, ücretsiz servisli kısa konaklama oteli.'),
    H(C1, 'Gümüş Çınar Kızılay', 'Ankara', 'Atatürk Bulvarı No: 112, Kızılay, Çankaya', 39.9205, 32.8545, 4, 0.40,
      'BREAKFAST', 2, 'city', 'Kızılay meydanında, bakanlıklara ve metroya yakın iş oteli.', plate='06'),
    H(C1, 'Gümüş Çınar Çankaya', 'Ankara', 'Tunalı Hilmi Caddesi No: 66, Kavaklıdere, Çankaya', 39.9032, 32.8610, 5, 0.30,
      'BREAKFAST', 2, 'city', "Kavaklıdere'nin elçilik ve mağaza sokaklarında, spa ve toplantı salonlu beş yıldızlı otel.", plate='06'),
    H(C1, 'Gümüş Çınar Ulus', 'Ankara', 'Anafartalar Caddesi No: 40, Ulus, Altındağ', 39.9420, 32.8570, 3, 0.20,
      'ROOM_ONLY', 2, 'city', 'Anadolu Medeniyetleri Müzesi ve Ankara Kalesi yürüme mesafesinde ekonomik otel.', plate='06'),
    H(C1, 'Gümüş Çınar Sıhhiye', 'Ankara', 'Mithatpaşa Caddesi No: 31, Sıhhiye, Çankaya', 39.9260, 32.8580, 3, 0.60,
      'BREAKFAST', 1, 'city', "Sıhhiye'de hastanelere ve Kızılay'a yakın, kahvaltısı dahil sade bir şehir oteli.", plate='06'),
    H(C1, 'Gümüş Çınar Alsancak', 'İzmir', 'Kıbrıs Şehitleri Caddesi No: 98, Alsancak, Konak', 38.4350, 27.1445, 4, 0.50,
      'BREAKFAST', 3, 'city', "Alsancak'ın restoran sokağında, Kordon'a beş dakika yürüyüş mesafesinde otel.", soldout=True, plate='35'),
    H(C1, 'Gümüş Çınar Konak', 'İzmir', 'Gazi Bulvarı No: 15, Konak', 38.4195, 27.1290, 3, 0.40,
      'BREAKFAST', 2, 'city', "Konak Meydanı ve Kemeraltı Çarşısı'na yürüyerek ulaşılan merkezi otel.", plate='35'),
    H(C1, 'Gümüş Çınar Trabzon', 'Trabzon', 'Kahramanmaraş Caddesi No: 55, Ortahisar', 41.0020, 39.7260, 4, 0.30,
      'BREAKFAST', 2, 'city', "Trabzon çarşısına ve Atatürk Alanı'na yakın, Karadeniz mutfağını sunan şehir oteli.", plate='61'),
    # ---- Altın Martı Otelleri: coastal resorts (12)
    H(C2, 'Altın Martı Lara Resort', 'Antalya', 'Güzeloba Mahallesi, Lara Caddesi No: 270, Muratpaşa', 36.8570, 30.8040, 5, 0.70,
      'ALL_INCLUSIVE', 2, 'coast', 'Lara kumsalında, çocuk kulübü ve beş havuzlu her şey dahil resort.',
      view=DENIZ, summer=True, soldout=True, plate='07'),
    H(C2, 'Altın Martı Lara Beach', 'Antalya', 'Barınaklar Mahallesi, Lara Yolu No: 118, Muratpaşa', 36.8510, 30.7870, 4, 0.40,
      'ALL_INCLUSIVE', 2, 'coast', 'Kumsala inen özel patikası ve açık büfe restoranı olan aile oteli.',
      view=DENIZ, summer=True, plate='07'),
    H(C2, 'Altın Martı Konyaaltı', 'Antalya', 'Liman Mahallesi, Konyaaltı Caddesi No: 94, Muratpaşa', 36.8660, 30.6380, 4, 0.50,
      'HALF_BOARD', 3, 'coast', 'Konyaaltı sahiline cadde karşısında, Toros dağları manzaralı yarım pansiyon otel.',
      view=DENIZ, summer=True, plate='07'),
    H(C2, 'Altın Martı Arapsuyu', 'Antalya', 'Arapsuyu Mahallesi, Boğaçayı Caddesi No: 12, Konyaaltı', 36.8750, 30.6200, 3, 0.50,
      'BREAKFAST', 2, 'coast', 'Konyaaltı plajına yürüme mesafesinde, havuzlu ve kahvaltısı dahil sakin bir otel.',
      summer=True, plate='07'),
    H(C2, 'Altın Martı Belek', 'Belek', 'Belek Turizm Merkezi, Üçkum Mevkii, Serik', 36.8630, 31.0580, 5, 0.90,
      'ALL_INCLUSIVE', 2, 'coast', 'Golf sahalarının ve geniş kumsalın arasında, spa ve aquapark sunan lüks resort.',
      view=DENIZ, summer=True, soldout=True, plate='07'),
    H(C2, 'Altın Martı Alanya', 'Alanya', 'Saray Mahallesi, İskele Caddesi No: 33', 36.5420, 31.9990, 4, 0.30,
      'ALL_INCLUSIVE', 2, 'coast', "Alanya Kalesi'nin eteğinde, Kleopatra Plajı'na kısa mesafede her şey dahil otel.",
      summer=True, plate='07'),
    H(C2, 'Altın Martı Yalıkavak', 'Bodrum', 'Yalıkavak Mahallesi, Marina Yolu No: 7', 37.1050, 27.2900, 5, 0.80,
      'HALF_BOARD', 3, 'coast', "Yalıkavak Marina'ya beş dakika mesafede, özel plajlı ve iskeleli butik resort.",
      view=DENIZ, summer=True, plate='48'),
    H(C2, 'Altın Martı Türkbükü', 'Bodrum', 'Türkbükü Mahallesi, Sahil Caddesi No: 21, Gölköy', 37.1290, 27.4180, 5, 0.60,
      'HALF_BOARD', 2, 'coast', 'Türkbükü koyunda, iskele restoranı ve gün batımı terası olan kıyı oteli.',
      view=DENIZ, summer=True, plate='48'),
    H(C2, 'Altın Martı Marmaris', 'Marmaris', 'Siteler Mahallesi, Atatürk Caddesi No: 58', 36.8540, 28.2760, 4, 0.40,
      'ALL_INCLUSIVE', 2, 'coast', "Marmaris körfezine bakan, Marmaris Marina'ya yakın her şey dahil otel.",
      view=DENIZ, summer=True, plate='48'),
    H(C2, 'Altın Martı İçmeler', 'Marmaris', 'İçmeler Mahallesi, Sahil Yolu No: 14', 36.8010, 28.2300, 3, 0.50,
      'HALF_BOARD', 2, 'coast', 'İçmeler sahilinde, yarım pansiyon hizmetli ve havuzlu aile oteli.', summer=True, plate='48'),
    H(C2, 'Altın Martı Kuşadası', 'Kuşadası', 'Kadınlar Denizi Mevkii, Atatürk Bulvarı No: 190', 37.8260, 27.2700, 4, 0.50,
      'ALL_INCLUSIVE', 2, 'coast', 'Kadınlar Denizi plajında, aquapark ve animasyon programı olan her şey dahil otel.',
      view=DENIZ, plate='09'),
    H(C2, 'Altın Martı Kuşadası Merkez', 'Kuşadası', 'Türkmen Mahallesi, Barbaros Hayrettin Paşa Bulvarı No: 22', 37.8570, 27.2580, 3, 0.30,
      'BREAKFAST', 1, 'coast', 'Kuşadası limanına ve çarşıya yürüyerek ulaşılan, kahvaltısı dahil şehir oteli.', plate='09'),
    # ---- Sabah Yeli Turizm: old Istanbul and Kapadokya (9)
    H(C3, 'Su Terazisi Konağı', 'İstanbul', 'Küçük Ayasofya Caddesi No: 42, Sultanahmet, Fatih', 41.0045, 28.9795, 4, 0.60,
      'BREAKFAST', 2, 'istanbul', "Sultanahmet'te Bizans sarnıcının üzerine kurulu, Ayasofya'ya iki dakika yürüyüş mesafesinde konak otel.",
      soldout=True),
    H(C3, 'Lalebahçe Sultanahmet', 'İstanbul', 'Akbıyık Caddesi No: 19, Sultanahmet, Fatih', 41.0050, 28.9810, 3, 0.30,
      'BREAKFAST', 2, 'istanbul', "Akbıyık Caddesi'nde, çatı terasından Marmara Denizi görünen küçük ve temiz bir otel."),
    H(C3, 'Galata Fener Suites', 'İstanbul', 'Galip Dede Caddesi No: 33, Tünel, Beyoğlu', 41.0270, 28.9745, 4, 0.50,
      'BREAKFAST', 3, 'istanbul', "Galata Kulesi'ne ve Tünel hattına yakın, mutfaklı suit odaları olan otel."),
    H(C3, 'Dikyokuş Evi', 'İstanbul', 'Serdar-ı Ekrem Sokağı No: 8, Galata, Beyoğlu', 41.0258, 28.9740, 3, 0.50,
      'BREAKFAST', 2, 'istanbul', "Galata'nın dik sokaklarında, restore edilmiş bir apartmanda sekiz odalı butik otel."),
    H(C3, 'Kızılvadi Mağara Evleri', 'Göreme', 'Müze Caddesi No: 14, Göreme', 38.6425, 34.8285, 4, 0.50,
      'BREAKFAST', 2, 'cappadocia', 'Göreme Açık Hava Müzesi yolunda, kayaya oyulmuş odaları ve vadi terası olan mağara otel.',
      view=VADI, soldout=True, plate='50'),
    H(C3, 'Tüf Vadisi Cave Suites', 'Göreme', 'Aydınkırağı Mahallesi, Güvercinlik Sokak No: 6, Göreme', 38.6440, 34.8300, 5, 0.60,
      'BREAKFAST', 3, 'cappadocia', "Güvercinlik Vadisi'ne bakan, şömineli ve jakuzili mağara suitler sunan butik otel.",
      view=VADI, plate='50'),
    H(C3, 'Kayabaşı Taş Konak', 'Uçhisar', 'Tekelli Mahallesi, Kale Yolu No: 3, Uçhisar', 38.6300, 34.8070, 5, 0.50,
      'BREAKFAST', 2, 'cappadocia', "Uçhisar Kalesi'nin yamacında, balon kalkış alanlarını gören taş konak otel.",
      view=VADI, plate='50'),
    H(C3, 'Bağbozumu Konağı', 'Ürgüp', 'Yunak Mahallesi, Bağlar Sokak No: 9, Ürgüp', 38.6320, 34.9120, 4, 0.40,
      'BREAKFAST', 2, 'cappadocia', "Ürgüp'ün eski bağ evlerinden dönüştürülmüş, şarap tadımı yapılan taş konak.",
      view=VADI, plate='50'),
    H(C3, 'Asmalı Taş Ev', 'Ürgüp', 'Esbelli Mahallesi, Asmalı Sokak No: 4, Ürgüp', 38.6340, 34.9100, 3, 0.30,
      'BREAKFAST', 1, 'cappadocia', 'Asma yapraklı avlusu olan, Ürgüp çarşısına beş dakika mesafede sade taş ev.', plate='50'),
    # ---- Tuz Kalesi Otelcilik: Aegean coast and Muğla towns (8)
    H(C4, 'Gümbet Mavi Dalga', 'Bodrum', 'Gümbet Mahallesi, Gümbet Sahil Yolu No: 61', 37.0335, 27.4045, 3, 0.30,
      'HALF_BOARD', 2, 'coast', 'Gümbet plajına yüz metre, havuzlu ve yarım pansiyon hizmetli aile oteli.', summer=True, plate='48'),
    H(C4, 'Bitez Yelken Otel', 'Bodrum', 'Bitez Mahallesi, Sahil Caddesi No: 17', 37.0300, 27.3860, 3, 0.50,
      'BREAKFAST', 2, 'coast', 'Bitez koyunda rüzgar sörfü okullarına yakın, bahçeli ve havuzlu otel.', summer=True, plate='48'),
    H(C4, 'Kalekapı Bodrum', 'Bodrum', 'Cumhuriyet Caddesi No: 32, Merkez', 37.0350, 27.4290, 4, 0.40,
      'BREAKFAST', 2, 'coast', "Bodrum Kalesi'ne ve çarşıya yürüme mesafesinde, çatı barı olan otel.", summer=True, plate='48'),
    H(C4, 'Tuzla Evi Çeşme', 'Çeşme', 'Ilıca Mahallesi, Sahil Caddesi No: 9', 38.3230, 26.3040, 4, 0.50,
      'BREAKFAST', 2, 'coast', 'Ilıca sahilinde, termal suyla ısıtılan havuzu olan butik otel.', view=DENIZ, plate='35'),
    H(C4, 'Alaçatı Hasat Evi', 'Alaçatı', 'Alaçatı Mahallesi, Kemalpaşa Caddesi No: 41', 38.2800, 26.3760, 4, 0.60,
      'BREAKFAST', 2, 'coast', "Alaçatı'nın taş evlerinden dönüştürülmüş, rüzgar değirmenlerine yakın otel.", plate='35'),
    H(C4, 'Alaçatı Taş Sokak Evi', 'Alaçatı', 'Alaçatı Mahallesi, 1005 Sokak No: 7', 38.2790, 26.3730, 3, 0.40,
      'BREAKFAST', 1, 'coast', 'Çarşıya iki dakika mesafede, avlulu ve altı odalı küçük taş ev otel.', plate='35'),
    H(C4, 'Dalyan Kamış Evi', 'Dalyan', 'Maraş Mahallesi, Kanal Boyu Caddesi No: 25, Ortaca', 36.8350, 28.6430, 3, 0.40,
      'BREAKFAST', 2, 'coast', "Dalyan Kanalı'na bakan terasıyla Kaunos kaya mezarlarını gören pansiyon tarzı otel.",
      summer=True, plate='48'),
    H(C4, 'Fethiye Liman Otel', 'Fethiye', 'Karagözler Mahallesi, Fevzi Çakmak Caddesi No: 70', 36.6230, 29.1120, 3, 0.50,
      'BREAKFAST', 3, 'coast', 'Fethiye limanına ve tekne turu iskelesine yürüme mesafesinde, deniz manzaralı otel.',
      view=DENIZ, summer=True, plate='48'),
    # ---- Kuşkonmaz Konukevleri: small guest houses (5)
    H(C5, 'Ölüdeniz Yamaç Evleri', 'Ölüdeniz', 'Ölüdeniz Mahallesi, Belcekız Caddesi No: 12, Fethiye', 36.5500, 29.1130, 3, 0.50,
      'HALF_BOARD', 2, 'coast', "Belcekız Plajı'na beş dakika, yamaçta havuzlu ve çam ağaçlarıyla çevrili konukevi.",
      view=DENIZ, summer=True, soldout=True, plate='48'),
    H(C5, 'Kaleiçi Hıdırlık Konağı', 'Antalya', 'Selçuk Mahallesi, Hıdırlık Sokak No: 5, Kaleiçi, Muratpaşa', 36.8830, 30.7060, 4, 0.50,
      'BREAKFAST', 2, 'coast', "Hıdırlık Kulesi'nin yanında, Osmanlı evinden dönüştürülmüş avlulu butik otel.",
      summer=True, plate='07'),
    H(C5, 'Kaleiçi Yat Limanı Pansiyon', 'Antalya', 'Barbaros Mahallesi, Mescit Sokak No: 11, Kaleiçi, Muratpaşa', 36.8845, 30.7050, 2, 0.40,
      'BREAKFAST', 1, 'coast', "Yat Limanı'na iki dakika mesafede, sade odalı ve kahvaltısı dahil pansiyon.",
      summer=True, plate='07'),
    H(C5, 'Uzungöl Gölgeli Dağ Evi', 'Uzungöl', 'Uzungöl Mahallesi, Göl Kenarı Caddesi No: 33, Çaykara', 40.6200, 40.2950, 3, 0.50,
      'BREAKFAST', 2, 'mountain', "Uzungöl'ün kıyısında, şöminesi ve göl manzaralı balkonları olan ahşap dağ evi.",
      view=GOL, plate='61'),
    H(C5, 'Uzungöl Çam Kokusu Evi', 'Uzungöl', 'Uzungöl Mahallesi, Yayla Yolu No: 8, Çaykara', 40.6170, 40.2990, 2, 0.30,
      'BREAKFAST', 1, 'mountain', 'Göle on dakika yürüme mesafesinde, Karadeniz kahvaltısı sunan sade konukevi.', plate='61'),
]

# Price for 2 adults per night in 2026 TRY at the lowest tier (low) and the highest tier (high), winter level.
RANGES = {
    'istanbul': {2: (1500, 2200), 3: (2400, 3800), 4: (3800, 6500), 5: (7500, 18000)},
    'coast': {2: (1300, 1900), 3: (2000, 3200), 4: (3200, 5500), 5: (6000, 14000)},
    'cappadocia': {2: (1800, 2600), 3: (2200, 3500), 4: (3500, 6500), 5: (6500, 13000)},
    'city': {2: (1000, 1500), 3: (1500, 2600), 4: (2600, 4500), 5: (5000, 9000)},
    'mountain': {2: (1100, 1600), 3: (1600, 2600), 4: (2600, 4000)},
}
SUMMER_FACTOR = 1.8      # Antalya, Bodrum and Muğla towns, 1 July to 31 August
NONREF_FACTOR = 0.87     # non-refundable next to free cancellation: about 13 percent cheaper
UPGRADE = {'ROOM_ONLY': ('BREAKFAST', 1.10), 'BREAKFAST': ('HALF_BOARD', 1.20), 'HALF_BOARD': ('ALL_INCLUSIVE', 1.25)}
MEAL_TR = {'ROOM_ONLY': 'Sadece oda', 'BREAKFAST': 'Kahvaltı dahil', 'HALF_BOARD': 'Yarım pansiyon',
           'FULL_BOARD': 'Tam pansiyon', 'ALL_INCLUSIVE': 'Her şey dahil'}
MEAL_CODE = {'ROOM_ONLY': 'RO', 'BREAKFAST': 'BB', 'HALF_BOARD': 'HB', 'FULL_BOARD': 'FB', 'ALL_INCLUSIVE': 'AI'}
# code, name, maxAdults, maxChildren, maxOccupancy, price multiplier, allotment range (low, high)
ROOM_DEFS = {
    'STD': ('Standart oda', 2, 1, 3, 1.0, (6, 10)),
    'VIEW': (None, 2, 1, 3, 1.25, (3, 6)),
    'FAM': ('Aile odası', 4, 2, 5, 1.6, (3, 5)),
    'SUITE': ('Suit', 3, 1, 4, 2.1, (2, 3)),
}
OCC_EXTRA, OCC_REDUCED = 0.25, 0.20   # extra person and single use, share of the 2-person price (as seed-demo.py)


def h32(text):
    return zlib.crc32(text.encode('utf-8'))


def fold(text):
    return sd.fold(text)


def round50(v):
    return int(round(v / 50.0) * 50)


def base_price(hotel):
    """2-adult winter price of the hotel's main room (standard) with its main board and free cancellation."""
    lo, hi = RANGES[hotel['region']][hotel['stars']]
    return lo + (hi - lo) * hotel['tier']


def weekend_factor(hotel):
    return (1.10, 1.12, 1.15)[h32(hotel['name']) % 3]


def room_types(hotel):
    """[(code, name, maxAdults, maxChildren, maxOccupancy, multiplier, allotment)] 2 to 4 per hotel."""
    codes = ['STD']
    if hotel['view']:
        codes.append('VIEW')
    codes.append('FAM')
    if hotel['stars'] >= 4:
        codes.append('SUITE')
    out = []
    for c in codes:
        name, adults, kids, occ, mult, (lo, hi) = ROOM_DEFS[c]
        allot = lo + h32(hotel['name'] + c) % (hi - lo + 1)
        out.append((c, name or hotel['view'], adults, kids, occ, mult, allot))
    return out


def rate_plans(hotel):
    """[(code, name, mealPlan, cancellationPolicy, freeCancellationDaysBefore, factor)] 1 to 3 per hotel.
    Two plans: free cancellation 1 to 7 days before arrival, next to a non-refundable one 13 percent cheaper."""
    meal = hotel['meal']
    days = 1 + h32(hotel['name'] + 'iptal') % 7
    plans = [(f'FLEX_{MEAL_CODE[meal]}', f'{MEAL_TR[meal]}, {days} gün öncesine kadar ücretsiz iptal', meal,
              'FREE_CANCELLATION', days, 1.0)]
    if hotel['plans'] >= 2:
        plans.append((f'NONREF_{MEAL_CODE[meal]}', f'{MEAL_TR[meal]}, iade edilmez', meal, 'NON_REFUNDABLE', None, NONREF_FACTOR))
    if hotel['plans'] >= 3 and meal in UPGRADE:
        up, factor = UPGRADE[meal]
        plans.append((f'FLEX_{MEAL_CODE[up]}', f'{MEAL_TR[up]}, {days} gün öncesine kadar ücretsiz iptal', up,
                      'FREE_CANCELLATION', days, factor))
    return plans


def summer_window(today):
    """1 July to 31 August of the current summer, or of the next one when this one is over."""
    year = today.year if today <= datetime.date(today.year, 8, 31) else today.year + 1
    return datetime.date(year, 7, 1), datetime.date(year, 8, 31)


def nightly_price(hotel, room_mult, plan_factor, night):
    """2-adult price for one night as the rate rules will produce it (default or summer rule, weekend base)."""
    price = base_price(hotel) * room_mult * plan_factor
    if hotel['summer']:
        start, end = summer_window(night)
        if start <= night <= end:
            price *= SUMMER_FACTOR
    if night.weekday() in (4, 5):  # Friday and Saturday nights, as RateRuleMath.isWeekendNight
        price *= weekend_factor(hotel)
    return round50(price)


def rate_rule_bodies(hotel, room_id, plan_id, room_mult, plan_factor, today):
    """Default rule and, for summer hotels, the season rule of one (room type, rate plan)."""
    wf = weekend_factor(hotel)

    def body(name, factor, valid_from, valid_to):
        b = base_price(hotel) * room_mult * plan_factor * factor
        return {'roomTypeId': room_id, 'ratePlanId': plan_id, 'name': name,
                'validFrom': valid_from.isoformat() if valid_from else None,
                'validTo': valid_to.isoformat() if valid_to else None, 'currency': 'TRY', 'baseOccupancy': 2,
                'baseAmount': round50(b), 'weekendBaseAmount': round50(b * wf),
                'extraPersonAmount': round50(b * OCC_EXTRA), 'reducedPersonAmount': round50(b * OCC_REDUCED), 'active': True}

    bodies = [body('Varsayılan fiyat', 1.0, None, None)]
    if hotel['summer']:
        start, end = summer_window(today)
        bodies.append(body('Yaz sezonu', SUMMER_FACTOR, start, end))
    return bodies


def soldout_dates(hotel, today, days):
    """A few Friday and Saturday nights (about one weekend in six) in the horizon, stable per calendar date, so a
    second run on the same day computes the same set."""
    if not hotel['soldout']:
        return []
    seed = h32(hotel['name']) % 6
    out = []
    for i in range(1, days):
        d = today + datetime.timedelta(days=i)
        if d.weekday() in (4, 5) and (d.toordinal() // 7 + seed) % 6 == 0:
            out.append(d)
    return out


def company_of(tag):
    return next(c for c in COMPANIES if c['tag'] == tag)


def partner_email(tag):
    return f'seed-otel-{tag}@waylo.test'


def tax_number(company_name):
    return demo_tax.demo_vkn(company_name)


def tourism_number(hotel):
    """Ministry certificate number in a plausible shape: KTB-<plate>-<year>-<5 digits> (invented, valid one year+)."""
    return f'KTB-{hotel["plate"]}-2026-{h32(hotel["name"]) % 90000 + 10000}'


def valid_until(today):
    return today + datetime.timedelta(days=400)


# ---- photos -----------------------------------------------------------------------------------------------------------
PLACE_CATS = {'istanbul': ('istanbul', 'city'), 'coast': ('coast', 'sea'), 'cappadocia': ('cappadocia',),
              'city': ('city',), 'mountain': ('mountain',)}
ALL_PLACE_CATS = {c for cats in PLACE_CATS.values() for c in cats}
NEUTRAL_CATS = ('room', 'suite', 'lobby', 'breakfast')
# SEARCH-DISCOVERY-CONTRACT 29.4: in Istanbul and the city hotels (Ankara, Izmir, Trabzon) the cover is a room, suite or
# lobby photo; place photos of those regions (Galata Tower, mosques, bridge, castle) may only follow it.
NEUTRAL_COVER_CATS = ('room', 'suite', 'lobby')
LANDMARK_REGIONS = ('istanbul', 'city')


def cover_groups(hotel):
    """Category groups a cover may come from, in order of preference."""
    if hotel['region'] in LANDMARK_REGIONS:
        return [NEUTRAL_COVER_CATS]
    return [(c,) for c in PLACE_CATS[hotel['region']]] + [NEUTRAL_COVER_CATS]


def cover_ok(hotel, entry):
    return any(entry.get('category') in g for g in cover_groups(hotel))


def photo_count(hotel):
    return {2: 3, 3: 4, 4: 4, 5: 5}[hotel['stars']]


def plan_photos(hotels, manifest, live=None):
    """(plan, warnings) of plan_photos_full, for callers that do not need the take-downs."""
    plan, warnings, _ = plan_photos_full(hotels, manifest, live)
    return plan, warnings


def plan_photos_full(hotels, manifest, live=None):
    """{hotel name: [manifest entries]}, the first entry is the cover. Cover: an unused photo of the hotel's cover
    categories (cover_groups: Istanbul and city hotels only room/suite/lobby, others their place category first); a
    cover is never used twice and never as another hotel's photo. Further photos: the hotel's place categories, neutral
    categories, 'pool' for the coast; a photo serves at most two hotels; place photos of another place never. Hotels
    get fewer photos (or none) when the manifest is too small; the second return value lists those warnings.

    live = {hotel name: [manifest entry or None per live photo, display order]} (None = a live photo that cannot be
    matched to the manifest). A live cover that is acceptable stays the cover and is reserved, so the manifest growing
    never repeats it; a live landmark cover is replaced by a new neutral cover (the old photo stays as a later one); an
    unmatched live cover is kept as it is (plan starts with None). Live photos are part of the plan and count for the
    two-hotels limit."""
    live = live or {}
    items = sorted(manifest, key=lambda e: e['file'])
    by_cat = {}
    for e in items:
        by_cat.setdefault(e.get('category'), []).append(e)
    used, covers, plan, warnings = {}, set(), {}, []
    ordered = sorted(hotels, key=lambda x: x['name'])
    live_use = set()  # files that are on some hotel live (any position): a new cover prefers photos outside this set
    for rows in live.values():
        live_use.update(e['file'] for e in rows if e is not None)
    kept = {}  # hotels whose live cover is a landmark photo: it stays as a later photo, a new cover is planned below
    for hotel in ordered:  # live photos first: reserve their covers, count the others
        rows = live.get(hotel['name']) or []
        if not rows:
            continue
        first, rest = rows[0], [e for e in rows[1:] if e is not None]
        if first is None:  # cannot be matched to the manifest: the live cover stays as it is
            plan[hotel['name']] = [None] + rest
        elif cover_ok(hotel, first) and first['file'] not in covers:  # not a cover of another hotel already
            plan[hotel['name']] = [first] + rest
            covers.add(first['file'])
        else:
            kept[hotel['name']] = [first] + rest
    for hotel in ordered:  # covers next, so no cover can be taken as a filler photo
        if hotel['name'] in plan:
            continue
        pool, fallback = [], []
        for group in cover_groups(hotel):  # the primary category first; a photo used nowhere yet wins (fewer take-downs)
            cands = [e for c in group for e in by_cat.get(c, []) if e['file'] not in covers]
            fresh = [e for e in cands if e['file'] not in live_use]
            if fresh:
                pool = fresh
                break
            if cands and not fallback:
                fallback = cands
        pool = pool or fallback
        if not pool:
            if hotel['name'] in kept:  # nothing neutral left: the live landmark cover stays rather than none
                plan[hotel['name']] = [None] + kept[hotel['name']][1:]
                warnings.append(f'{hotel["name"]}: nötr kapak kalmadı, mevcut kapak kalıyor')
            else:
                warnings.append(f'{hotel["name"]}: kapak için uygun fotoğraf kalmadı, fotoğrafsız bırakılacak')
            continue
        cover = pool[h32(hotel['name']) % len(pool)]
        covers.add(cover['file'])
        plan[hotel['name']] = [cover] + [e for e in kept.get(hotel['name'], []) if e['file'] != cover['file']]
    # Live gallery photos (everything after the cover at this point) under the network rules: a photo that is the cover
    # of a hotel is in no other hotel's gallery, any other photo is on at most two hotels (the first two in name order).
    # The extra copies are take-downs; the cover and unknown (None) photos are never touched.
    takedowns, used = {}, {}
    for hotel in ordered:
        chosen = plan.get(hotel['name'])
        if not chosen:
            continue
        own = chosen[0]['file'] if chosen[0] is not None else None
        gallery = []
        for e in chosen[1:]:
            if e['file'] == own:
                continue
            if e['file'] in covers or used.get(e['file'], 0) >= 2:
                takedowns.setdefault(hotel['name'], []).append(e)
            else:
                used[e['file']] = used.get(e['file'], 0) + 1
                gallery.append(e)
        plan[hotel['name']] = [chosen[0]] + gallery
    for goal_of in (lambda h: min(3, photo_count(h)), photo_count):  # everyone gets 3 first, then the rest up to the target
        for hotel in ordered:
            chosen = plan.get(hotel['name'])
            if not chosen:
                continue
            cats = list(PLACE_CATS[hotel['region']]) + list(NEUTRAL_CATS) + (['pool'] if hotel['region'] == 'coast' else [])
            pool = [e for c in cats for e in by_cat.get(c, [])
                    if e['file'] not in covers and used.get(e['file'], 0) < 2]
            start = h32(hotel['name'] + 'foto')
            k = 0
            while len(chosen) < goal_of(hotel) and k < len(pool):
                e = pool[(start + k) % len(pool)]
                k += 1
                if e in chosen or used.get(e['file'], 0) >= 2:
                    continue
                chosen.append(e)
                used[e['file']] = used.get(e['file'], 0) + 1
    for hotel in ordered:
        chosen = plan.get(hotel['name'])
        if chosen and len(chosen) < 3:
            warnings.append(f'{hotel["name"]}: yalnızca {len(chosen)} fotoğraf bulundu (hedef {photo_count(hotel)})')
    return plan, warnings, takedowns


MIN_PHOTO_WIDTH, MIN_PHOTO_HEIGHT = 800, 600  # hotel-service refuses smaller uploads (400 IMAGE_TOO_SMALL)
MAX_PHOTOS = 5  # SEARCH-DISCOVERY-CONTRACT 29.4: a hotel shows 3 to 5 photos


def too_small(entry):
    w, h = entry.get('width'), entry.get('height')
    return (w is not None and w < MIN_PHOTO_WIDTH) or (h is not None and h < MIN_PHOTO_HEIGHT)


def load_manifest():
    """Manifest entries whose file exists and is big enough for the upload, each with 'scan' = scan_hash of the local
    file (the photo identity). A too small photo is skipped with one warning line naming it (the file stays)."""
    mf = MEDIA_DIR / 'manifest.json'
    if not mf.exists():
        return []
    out = []
    for e in json.loads(mf.read_text(encoding='utf-8')):
        path = MEDIA_DIR / e['file']
        if not path.exists():
            continue
        if too_small(e):
            print(f'  [!] fotoğraf atlandı (en az {MIN_PHOTO_WIDTH}x{MIN_PHOTO_HEIGHT} gerekir): {e["file"]} {e.get("width")}x{e.get("height")}')
            continue
        out.append(dict(e, scan=scan_hash(path.read_bytes())))
    return out


# ---------------------------------------------------------------------------------------------------------------------
# API steps (everything below needs the running stack)
# ---------------------------------------------------------------------------------------------------------------------
def ensure_partner(email, pw):
    """Login, else register + mark verified (the pattern of seed-demo.py / seed-car-partner.py)."""
    tok = sd.login(email, pw)
    if tok:
        return tok
    s, _ = sd.call('POST', '/api/auth/register', {'firstName': 'Otel', 'lastName': 'Partner', 'email': email, 'password': pw})
    if s not in (200, 201):
        sys.exit(f'HATA [{s}] partner kaydı {email} (kullanıcı var ama şifre uyuşmuyor olabilir)')
    import subprocess
    import time
    subprocess.run(['docker', 'exec', 'waylo-postgres', 'psql', '-U', 'waylo', '-d', 'auth_db', '-tAc',
                    f"UPDATE users SET email_verified = true WHERE email = '{sd.q(email)}'"], check=True, capture_output=True)
    time.sleep(13)  # gateway register limit 5/min, only after a NEW registration
    tok = sd.login(email, pw)
    if not tok:
        sys.exit(f'HATA partner girişi {email}')
    print(f'  partner kullanıcısı oluşturuldu: {email}')
    return tok


def upload_doc(org, partner, doc_type, number, valid, hotel_id=None):
    fields = {'type': doc_type, 'documentNumber': number, 'validUntil': valid.isoformat() if valid else None, 'hotelId': hotel_id}
    body, ctype = hotel_documents._multipart(fields, hotel_documents.PDF)
    s, b = hotel_documents._request('POST', f'{sd.BASE}/api/partner/organizations/{org}/hotel-documents',
                                    hotel_documents.bearer(partner), body, ctype)
    if s != 201:
        sys.exit(f'HATA [{s}] belge yükleme {doc_type} {str(b)[:160]}')
    return hotel_documents._unwrap(b)['id']


def ensure_document(org, partner, admin, doc_type, number, valid, hotel_id=None):
    """APPROVED -> skip. PENDING -> approve the open one. Otherwise upload and approve. Returns True when it wrote."""
    s, b = sd.call('GET', f'/api/partner/organizations/{org}/hotel-documents/status', token=partner)
    reqs = ((b.get('data') or {}).get('requirements') or []) if s == 200 else []
    mine = [r for r in reqs if r.get('type') == doc_type and (hotel_id is None or r.get('hotelId') == hotel_id)]
    if any(r.get('state') == 'APPROVED' for r in mine):
        return False
    pending = next((r.get('documentId') for r in mine if r.get('state') == 'PENDING' and r.get('documentId')), None)
    doc = pending or upload_doc(org, partner, doc_type, number, valid, hotel_id)
    s, _ = sd.call('POST', f'/api/admin/hotel-documents/{doc}/approve', token=admin)
    if s not in (200, 204):
        sys.exit(f'HATA [{s}] belge onayı {doc_type}')
    return True


def ensure_rooms_and_plans(hid, hotel, partner):
    wrote = []
    types = {t['code']: t for t in sd.as_list(sd.call('GET', f'/api/hotels/{hid}/room-types', token=partner)[1].get('data'))}
    for code, name, adults, kids, occ, _m, _a in room_types(hotel):
        if code not in types:
            types[code] = sd.must('POST', f'/api/hotels/{hid}/room-types', {
                'code': code, 'name': name, 'maxAdults': adults, 'maxChildren': kids, 'maxOccupancy': occ}, partner)
            wrote.append(f'oda {code}')
    plans = {p['code']: p for p in sd.as_list(sd.call('GET', f'/api/hotels/{hid}/rate-plans', token=partner)[1].get('data'))}
    for code, name, meal, policy, days, _f in rate_plans(hotel):
        if code not in plans:
            body = {'code': code, 'name': name, 'mealPlan': meal, 'cancellationPolicy': policy}
            if days is not None:
                body['freeCancellationDaysBefore'] = days
            plans[code] = sd.must('POST', f'/api/hotels/{hid}/rate-plans', body, partner)
            wrote.append(f'plan {code}')
    return types, plans, wrote


# D123 section 5: amenities of the demo hotels, chosen from what each invented hotel is (region, stars, meal plan,
# view). Accessibility only for the five-star demo hotels, so the other pages show that nothing was entered.
# i5 (01.01.2027): every catalogue entry on at least COVERAGE_MIN demo hotels in different cities, so a filter such as
# "Rehber köpek kabul edilir" never finds 0 of our hotels. Computed from the fixed HOTELS list and the live catalogue,
# so each run gives the same result (idempotent). --amenities-base writes the old set again (the way back).
COVERAGE_MIN = 3
COVERAGE = {}  # hotel name -> (extra hotel codes, extra STD room codes)


def plan_coverage(catalogue, base=None):
    """catalogue: [(code, level)]. Adds each code to demo hotels of other cities until COVERAGE_MIN cities have it."""
    base = base or {h['name']: amenities_of(h, extra=False) for h in HOTELS}
    order = sorted(HOTELS, key=lambda h: h['name'])
    plan = {h['name']: (set(), set()) for h in HOTELS}
    for code, level in catalogue:
        def has(h):
            codes, rooms = base[h['name']][0], base[h['name']][1]
            extra = plan[h['name']][0 if level == 'HOTEL' else 1]
            return code in extra or (code in codes if level == 'HOTEL' else any(code in v for v in rooms.values()))
        cities = {h['city'] for h in order if has(h)}
        start = sum(map(ord, code)) % len(order)  # spread the codes over the list, always the same place
        for h in order[start:] + order[:start]:
            if len(cities) >= COVERAGE_MIN:
                break
            if h['city'] in cities or has(h):
                continue
            plan[h['name']][0 if level == 'HOTEL' else 1].add(code)
            cities.add(h['city'])
    return {k: (sorted(a), sorted(b)) for k, (a, b) in plan.items() if a or b}


def amenities_of(hotel, extra=True):
    """(hotelCodes, {room type code: codes}, accessibleRooms, narrowestDoorCm, entranceSteps)"""
    codes = ['free_wifi', 'reception_24h']
    region, stars, desc = hotel['region'], hotel['stars'], hotel['desc'].lower()
    if region in ('coast', 'cappadocia', 'mountain') or stars >= 4:
        codes.append('parking')
    if 'havalimanı' in hotel['name'].lower() or 'servis' in desc:
        codes.append('airport_shuttle')
    if region == 'coast':
        codes += ['outdoor_pool', 'private_beach']
    if 'çocuk kulübü' in desc or hotel['meal'] == 'ALL_INCLUSIVE':
        codes += ['kids_club', 'kids_pool', 'playground']
    if 'spa' in desc or stars >= 5:
        codes += ['spa', 'hammam', 'sauna']
    if 'termal' in desc or 'kaplıca' in desc:
        codes.append('thermal_spa')
    if stars >= 4:
        codes += ['fitness', 'restaurant', 'bar', 'room_service', 'elevator']
    if 'toplantı' in desc or (region in ('city', 'istanbul') and stars >= 4):
        codes.append('meeting_room')
    rooms = {}
    for code, *_ in room_types(hotel):
        rc = ['air_conditioning', 'in_room_safe']
        if stars >= 4:
            rc.append('minibar')
        if code == 'VIEW':
            rc.append('sea_view' if hotel['view'] == DENIZ else 'balcony')
        if code == 'FAM':
            rc.append('family_room')
        if code == 'SUITE':
            rc += ['bathtub', 'work_desk', 'balcony']
        if region in ('city', 'istanbul'):
            rc.append('work_desk')
        rooms[code] = sorted(set(rc))
    access = (None, None, None)
    if stars >= 5:
        codes += ['step_free_entrance', 'ramp', 'accessible_parking']
        rooms['STD'] = sorted(set(rooms['STD'] + ['accessible_room', 'grab_bar_bathroom']))
        access = (2, 90, 0)
    more = COVERAGE.get(hotel['name']) if extra else None
    if more:
        codes += more[0]
        rooms['STD'] = sorted(set(rooms['STD'] + more[1]))
        if 'accessible_room' in rooms['STD'] and access[0] is None:
            access = (1, 90, 0)  # an accessible room comes with its numbers
        elif 'step_free_entrance' in codes and access[2] is None:
            access = (access[0], access[1], 0)
    return sorted(set(codes)), rooms, *access


def ensure_amenities(hid, hotel, types, partner):
    """PUT /api/hotels/{id}/amenities only when it differs (idempotent). Touches only this seed's own hotels."""
    codes, rooms, acc, door, steps = amenities_of(hotel)
    want_rooms = {types[c]['id']: v for c, v in rooms.items() if c in types}
    s, cur = sd.call('GET', f'/api/hotels/{hid}/amenities?includeInactive=true', token=partner)
    if s == 404:
        return False  # hotel-service without V24 yet
    d = (cur or {}).get('data') or {}
    have_rooms = {r['roomTypeId']: sorted(r['codes']) for r in d.get('roomTypes', [])}
    a = d.get('access') or {}
    if (sorted(d.get('hotelCodes', [])) == codes and all(have_rooms.get(k) == v for k, v in want_rooms.items())
            and (a.get('accessibleRooms'), a.get('narrowestDoorCm'), a.get('entranceSteps')) == (acc, door, steps)):
        return False
    sd.must('PUT', f'/api/hotels/{hid}/amenities', {
        'hotelCodes': codes, 'roomTypes': [{'roomTypeId': k, 'codes': v} for k, v in want_rooms.items()],
        'accessibleRooms': acc, 'narrowestDoorCm': door, 'entranceSteps': steps}, partner)
    return True


def live_catalogue():
    """[(code, level)] of the public catalogue; empty (no coverage) when hotel-service cannot be reached."""
    s, b = sd.call('GET', '/api/hotels/amenity-catalogue')
    return [(c['code'], c.get('level', 'HOTEL')) for c in (b or {}).get('data') or []] if s == 200 else []


def amenities_pass(companies, pw):
    """Amenities of the existing demo hotels only (our invented companies, logged in as their seed partner)."""
    changed = 0
    for company in companies:
        partner = sd.login(partner_email(company['tag']), pw)
        m = sd.find_org(company['name'], partner) if partner else None
        if not m:
            print(f'{company["name"]}: yok, atlandı')
            continue
        have = {fold(h['name']): h for h in sd.as_list(sd.call('GET', f'/api/hotels?organizationId={m["organizationId"]}', token=partner)[1].get('data'))}
        for hotel in (h for h in HOTELS if h['company'] == company['tag']):
            h = have.get(fold(hotel['name']))
            if not h or h.get('publicationStatus') == 'ARCHIVED':
                continue
            types = {t['code']: t for t in sd.as_list(sd.call('GET', f'/api/hotels/{h["id"]}/room-types', token=partner)[1].get('data'))}
            if ensure_amenities(h['id'], hotel, types, partner):
                changed += 1
                print(f'  ok    {hotel["name"]}: olanaklar')
    print(f'olanaklar: {changed} otel güncellendi')


def same_rule(old, body):
    if (old.get('validFrom') or None) != body['validFrom'] or (old.get('validTo') or None) != body['validTo']:
        return False
    return sd.same_rule(old, body)


def ensure_rules(hid, hotel, types, plans, partner, today):
    wrote = []
    auto = sd.call('GET', f'/api/hotels/{hid}/automation', token=partner)[1].get('data') or {}
    old_inv = {str(r['roomTypeId']): r for r in auto.get('inventoryRules') or []}
    old_rate = {}
    for r in auto.get('rateRules') or []:
        old_rate[(str(r['roomTypeId']), str(r['ratePlanId']), r.get('name'))] = r
    for code, _n, _a, _k, _o, mult, allot in room_types(hotel):
        rt = types[code]['id']
        want = {'defaultAllotment': allot, 'horizonDays': DAYS, 'active': True}
        o = old_inv.get(str(rt))
        if not (o and all(o.get(k) == v for k, v in want.items())):
            sd.must('PUT', f'/api/hotels/{hid}/automation/inventory-rules/{rt}', want, partner)
            wrote.append(f'stok kuralı {code}')
        for pcode, _pn, _m, _pol, _d, factor in rate_plans(hotel):
            for body in rate_rule_bodies(hotel, rt, plans[pcode]['id'], mult, factor, today):
                o = old_rate.get((str(rt), str(plans[pcode]['id']), body['name']))
                if o and same_rule(o, body):
                    continue
                if o:
                    if o.get('version') is not None:
                        body['expectedVersion'] = o['version']
                    sd.must('PUT', f'/api/hotels/{hid}/automation/rate-rules/{o["id"]}', body, partner)
                else:
                    sd.must('POST', f'/api/hotels/{hid}/automation/rate-rules', body, partner)
                wrote.append(f'fiyat kuralı {code}/{pcode}/{body["name"]}')
    return wrote


def apply_rules(hid, partner, today, reset):
    if reset:
        rng = {'from': today.isoformat(), 'to': (today + datetime.timedelta(days=DAYS)).isoformat()}
        sd.must('POST', f'/api/hotels/{hid}/automation/reset', rng, partner)
    sd.must('POST', f'/api/hotels/{hid}/automation/apply', None, partner)


def ensure_soldout(hid, hotel, types, partner, today):
    dates = soldout_dates(hotel, today, DAYS)
    if not dates:
        return 0
    items = []
    for code, *_ in room_types(hotel):
        rt = types[code]['id']
        rows = sd.as_list(sd.call('GET', f'/api/hotels/{hid}/inventory?from={dates[0]}&to={dates[-1]}&roomTypeId={rt}',
                                  token=partner)[1].get('data'))
        have = {r['stayDate']: r for r in rows}
        for d in dates:
            row = have.get(d.isoformat())
            if row is not None and row.get('allotment') != 0:
                items.append({'roomTypeId': rt, 'stayDate': d.isoformat(), 'allotment': 0, 'expectedVersion': row.get('version')})
    if items:
        sd.must('PUT', f'/api/hotels/{hid}/inventory', {'reason': 'demo: bu tarihlerde dolu', 'items': items[:400]}, partner)
    return len(items)


def photo_note(e):
    return f'Fotoğraf: {sd.note_author(e["author"])} · {e["license"]} · Wikimedia Commons'


# ---- photo identity ---------------------------------------------------------------------------------------------------
TAKEDOWN_REASON = 'Yinelenen demo fotoğrafı (otel ağı tohumu)'  # REJECT needs a reason of at least 5 characters
# hotel-service strips EXIF/XMP/IPTC/COM (media/MediaFiles.java) but keeps the JPEG scan data, so the sha256 of the bytes
# from the first SOS marker (FF DA) to the end is the same for the local file and for the live media file. The credit
# note + width + height used before collided (the same author uploads several photos of one size).
_STANDALONE = {0x01, 0xD0, 0xD1, 0xD2, 0xD3, 0xD4, 0xD5, 0xD6, 0xD7, 0xD8}


def sos_offset(data):
    """Offset of the first real SOS marker (FF DA) of a JPEG, found by walking the marker segments, so an FF DA inside
    an APP/EXIF segment (e.g. an embedded thumbnail) is never taken. None when the bytes are not a JPEG with a scan."""
    if len(data) < 4 or data[0] != 0xFF or data[1] != 0xD8:
        return None
    i = 2
    n = len(data)
    while i + 1 < n:
        if data[i] != 0xFF:
            return None
        while i + 1 < n and data[i + 1] == 0xFF:  # fill bytes
            i += 1
        if i + 1 >= n:
            return None
        marker = data[i + 1]
        if marker == 0xDA:
            return i
        if marker in _STANDALONE:
            i += 2
            continue
        if marker == 0xD9 or i + 4 > n:
            return None
        i += 2 + int.from_bytes(data[i + 2:i + 4], 'big')
    return None


def scan_hash(data):
    """sha256 hex of the JPEG bytes from the first SOS marker to the end; None when there is no scan."""
    off = sos_offset(data)
    return hashlib.sha256(data[off:]).hexdigest() if off is not None else None


def download_media(hid, media_id, token):
    """Raw bytes of a live media file as the partner (GET /api/hotels/{id}/media/{mediaId}/file), None on any failure."""
    req = urllib.request.Request(sd.BASE + f'/api/hotels/{hid}/media/{media_id}/file', headers={'Authorization': 'Bearer ' + token})
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            return r.read()
    except (urllib.error.URLError, OSError):
        return None


_SCANS = {}  # media id -> scan hash (a media file never changes, so one download per photo per run)


def with_scans(hid, rows, token, fetch=None):
    """The rows with 'scan' filled from the live file (None when the file cannot be read). Only live rows are fetched."""
    fetch = fetch or download_media
    out = []
    for x in rows:
        scan = x.get('scan')
        if scan is None and x.get('reviewStatus') in ('APPROVED', 'PENDING') and x.get('id') is not None:
            if x['id'] not in _SCANS:
                data = fetch(hid, x['id'], token)
                _SCANS[x['id']] = scan_hash(data) if data else None
            scan = _SCANS[x['id']]
        out.append(dict(x, scan=scan))
    return out


def manifest_index(manifest):
    return {e['scan']: e for e in manifest if e.get('scan')}


def live_entries(rows, index):
    """The hotel's live photos (APPROVED or PENDING) in display order as manifest entries; None where a photo cannot be
    matched to the manifest (matching is by the scan hash of the file, see scan_hash)."""
    live = sorted((x for x in rows if x.get('reviewStatus') in ('APPROVED', 'PENDING')), key=lambda x: x.get('sortOrder') or 0)
    return [index.get(x.get('scan')) if x.get('scan') else None for x in live]


def photos_to_upload(existing, chosen, down=frozenset()):
    """Top-up rule. chosen[0] is the cover (None = keep the live cover as it is). The cover is uploaded whenever it is
    not there yet, even when the hotel is at its target (a landmark cover gets replaced that way); the other entries
    fill up to len(chosen). `existing` are the hotel's own media rows with their 'scan' (REJECTED ones do not count). A
    photo counts as present when its scan hash matches. `down` = scan hashes that are about to be taken down: they do
    not count, so the replacements are uploaded first and the hotel never drops below its target."""
    live = [x for x in existing if x.get('reviewStatus') in ('APPROVED', 'PENDING') and not (x.get('scan') and x.get('scan') in down)]
    have = {x.get('scan') for x in live if x.get('scan')}
    absent = lambda e: e.get('scan') not in have
    cover = chosen[0] if chosen else None
    todo = [cover] if cover is not None and absent(cover) else []
    missing = len(chosen) - len(live) - len(todo)
    others = [e for e in chosen[1:] if e is not None and absent(e)]
    return todo + others[:max(missing, 0)]


def order_with_cover(rows, cover_id):
    """All photo ids of the hotel in display order with the cover first (PUT .../media/order wants every photo
    exactly once). None when nothing has to change."""
    ids = [x['id'] for x in sorted(rows, key=lambda x: x.get('sortOrder') or 0)]
    if cover_id is None or cover_id not in ids or ids[0] == cover_id:
        return None
    return [cover_id] + [i for i in ids if i != cover_id]


def shared_scans(plan):
    """Scan hashes of photos that are in the plan of two or more hotels (the first to go when a hotel has too many)."""
    count = {}
    for chosen in plan.values():
        for scan in {e.get('scan') for e in chosen if e is not None and e.get('scan')}:
            count[scan] = count.get(scan, 0) + 1
    return {s for s, n in count.items() if n >= 2}


def overflow_removals(rows, down_scans, new_count, cover_scan, shared, known=None):
    """Live rows to take down so the hotel ends with at most MAX_PHOTOS photos (new_count = uploads still to come).
    Order: the demoted old cover first (the row displayed first today, when a new cover is planned), then photos that are
    also on another hotel, later display positions first. Never the cover, never an unknown photo (a scan that is not in
    the manifest), never the old cover when no new cover is planned (cover_scan None); only the excess is removed, so the
    hotel never ends below MAX_PHOTOS because of this (and MAX_PHOTOS is not below any hotel's target)."""
    live = sorted((x for x in rows if x.get('reviewStatus') in ('APPROVED', 'PENDING') and not (x.get('scan') and x['scan'] in down_scans)),
                  key=lambda x: x.get('sortOrder') or 0)
    excess = len(live) + new_count - MAX_PHOTOS
    if excess <= 0:
        return []
    first = next((x for x in live if x.get('reviewStatus') == 'APPROVED'), None)
    removable = lambda x: bool(x.get('scan')) and x['scan'] != cover_scan and (known is None or x['scan'] in known)
    picks = []
    if cover_scan is not None and first is not None and removable(first):
        picks.append(first)
    for x in reversed(live):
        if len(picks) >= excess:
            break
        if x not in picks and removable(x) and x['scan'] in shared and x is not first:
            picks.append(x)
    return picks[:excess]


def ensure_photos(hid, hotel, chosen, partner, admin, down=(), shared=frozenset(), known=None):
    """Completes the hotel up to len(chosen) photos and puts the planned cover first (a complete hotel with the right
    cover is a skip). New photos come after the existing ones, so an acceptable live cover stays the cover; a live
    landmark cover is replaced by the neutral planned cover. Reordering needs no new approval. `down` = manifest entries
    whose live copy on this hotel must go (duplicates across the network): they are rejected as admin LAST, after the
    top-up photos are approved and the order is set, and only when all of that worked, so the hotel never drops below
    its target. The cover row and unknown photos are never rejected."""
    path = f'/api/hotels/{hid}/media/mine'
    mine = with_scans(hid, sd.call('GET', path, token=partner)[1].get('data') or [], partner)
    down_scans = {e['scan'] for e in down if e.get('scan')}
    todo = photos_to_upload(mine, chosen, down_scans)
    cover = chosen[0] if chosen else None
    cover_scan = cover.get('scan') if cover is not None else None
    first = next(iter(sorted((x for x in mine if x.get('reviewStatus') == 'APPROVED'), key=lambda x: x.get('sortOrder') or 0)), None)
    cover_live = next((x for x in mine if x.get('reviewStatus') == 'APPROVED' and cover_scan and x.get('scan') == cover_scan), None)
    wrong_first = cover is not None and cover_live is not None and first is not None and first['id'] != cover_live['id']
    extra = [x for x in mine if x.get('reviewStatus') in ('APPROVED', 'PENDING') and x.get('scan') and x['scan'] in down_scans
             and x['scan'] != cover_scan]
    extra += overflow_removals(mine, down_scans, len(todo), cover_scan, shared, known)
    extra_scans = {x['scan'] for x in extra if x.get('scan')}
    pending = [x['id'] for x in mine if x.get('reviewStatus') == 'PENDING' and x.get('scan') not in extra_scans]
    if not todo and not pending and not wrong_first and not extra:
        return 0
    ids = list(pending)
    cover_id = cover_live['id'] if cover_live else None
    failed = False
    for e in todo:
        s, b = sd.upload_file(f'/api/hotels/{hid}/media', hid, MEDIA_DIR / e['file'],
                              {'caption': hotel['name'], 'rightsSource': 'LICENSED', 'rightsNote': photo_note(e)}, partner)
        if s not in (200, 201):
            print(f'  [!] {hotel["name"]}: yükleme {e["file"]} {s} {str(b)[:120]}')
            failed = True
            continue
        ids.append(b['data']['id'])
        if e is cover:
            cover_id = b['data']['id']
    changed = 0
    approved_ids = set()
    for mid in ids:
        s, _ = sd.call('POST', f'/api/admin/hotel-media/{mid}/decisions', {'decision': 'APPROVE', 'reason': 'demo seed: lisanslı foto'}, admin)
        if s == 200:
            approved_ids.add(mid)
            changed += 1
        else:
            failed = True
    if cover_id is not None and (cover_live is not None or cover_id in approved_ids):
        fresh = sd.call('GET', path, token=partner)[1].get('data') or []
        order = order_with_cover(fresh, cover_id)
        if order:
            sd.must('PUT', f'/api/hotels/{hid}/media/order', {'ids': order}, partner)
            changed += 1
    if extra and failed:
        print(f'  [!] {hotel["name"]}: üstüne ekleme tamamlanamadı, yinelenen fotoğraflar bu koşuda kaldırılmadı')
    elif extra:
        for x in extra:
            if x['id'] == cover_id:
                continue
            s, _ = sd.call('POST', f'/api/admin/hotel-media/{x["id"]}/decisions', {'decision': 'REJECT', 'reason': TAKEDOWN_REASON}, admin)
            if s == 200:
                changed += 1
            else:
                print(f'  [!] {hotel["name"]}: yinelenen foto kaldırılamadı ({s})')
    return changed


def gather_live(pw, manifest):
    """Read only: the live photos of every planned hotel that exists already, as manifest entries in display order
    ({hotel name: [entry or None]}). Needs the partner accounts to exist; missing ones are skipped."""
    index = manifest_index(manifest)
    live = {}
    for company in COMPANIES:
        partner = sd.login(partner_email(company['tag']), pw)
        m = sd.find_org(company['name'], partner) if partner else None
        if not m:
            continue
        have = {fold(h['name']): h for h in sd.as_list(sd.call('GET', f'/api/hotels?organizationId={m["organizationId"]}', token=partner)[1].get('data'))}
        for hotel in (h for h in HOTELS if h['company'] == company['tag']):
            h = have.get(fold(hotel['name']))
            if not h:
                continue
            rows = with_scans(h['id'], sd.call('GET', f'/api/hotels/{h["id"]}/media/mine', token=partner)[1].get('data') or [], partner)
            entries = live_entries(rows, index)
            if entries:
                live[hotel['name']] = entries
    return live


def seed_company(company, pw, admin, today, photo_plan, takedowns=None, shared=frozenset(), known=None):
    partner = ensure_partner(partner_email(company['tag']), pw)
    org = sd.ensure_org(company['name'], partner, admin)
    sd.ensure_commission('HOTEL', org, COMMISSION, admin)
    partner = sd.login(partner_email(company['tag']), pw)  # fresh token after org creation
    tax_new = ensure_document(org, partner, admin, 'TAX_CERTIFICATE', tax_number(company['name']), None)
    existing = {fold(h['name']): h for h in sd.as_list(sd.call('GET', f'/api/hotels?organizationId={org}', token=partner)[1].get('data'))}
    hotels = [h for h in HOTELS if h['company'] == company['tag']]
    print(f'{company["name"]}: {len(hotels)} otel' + (' (vergi levhası onaylandı)' if tax_new else ''))
    for hotel in hotels:
        wrote = []
        h = existing.get(fold(hotel['name']))
        if h and h.get('publicationStatus') == 'ARCHIVED':
            print(f'  skip  {hotel["name"]} (ARCHIVED, dokunulmaz)')
            continue
        if not h:
            h = sd.must('POST', '/api/hotels', {'name': hotel['name'], 'city': hotel['city'], 'country': COUNTRY,
                                               'address': hotel['address'], 'starRating': hotel['stars'],
                                               'description': hotel['desc'], 'latitude': hotel['lat'], 'longitude': hotel['lon'],
                                               'organizationId': org}, partner)
            wrote.append('otel')
        hid = h['id']
        types, plans, w = ensure_rooms_and_plans(hid, hotel, partner)
        wrote += w
        w = ensure_rules(hid, hotel, types, plans, partner, today)
        wrote += w
        apply_rules(hid, partner, today, reset=bool(w))
        if ensure_document(org, partner, admin, 'TOURISM_CERTIFICATE', tourism_number(hotel), valid_until(today), hid):
            wrote.append('turizm belgesi')
        if sd.ensure_arrival_facts(hid, partner):
            wrote.append('giriş/çıkış saati')
        status = h.get('publicationStatus')
        if status != 'PUBLISHED':
            if status == 'SUSPENDED':
                sd.call('POST', f'/api/admin/hotels/{hid}/publication-status', {'decision': 'REINSTATE', 'reason': 'demo seed reinstate'}, admin)
            elif not sd.publish(hid, partner, admin):
                print(f'  [!] {hotel["name"]}: yayın tamamlanamadı (durum {status})')
            wrote.append('yayın')
        n = ensure_soldout(hid, hotel, types, partner, today)
        if n:
            wrote.append(f'{n} dolu gün')
        if ensure_amenities(hid, hotel, types, partner):
            wrote.append('olanaklar')
        chosen = photo_plan.get(hotel['name'])
        if chosen:
            n = ensure_photos(hid, hotel, chosen, partner, admin, (takedowns or {}).get(hotel['name'], ()), shared, known)
            if n:
                wrote.append(f'{n} foto')
        print(f'  ok    {hotel["name"]}: {", ".join(wrote)}' if wrote else f'  skip  {hotel["name"]}')


def print_takedowns(takedowns):
    """The planned take-downs (duplicate gallery photos), one line per hotel; nothing when the network is clean."""
    total = sum(len(v) for v in takedowns.values())
    print(f'Kaldırılacak yinelenen foto: {total}')
    for name in sorted(takedowns):
        print(f'    {name}: ' + ', '.join(e['file'] for e in takedowns[name]))


def print_plan(photo_plan, warnings, today, takedowns=None):
    print(f'Plan: {len(COMPANIES)} şirket, {len(HOTELS)} otel, {DAYS} gün stok, bugün {today}')
    for c in COMPANIES:
        hs = [h for h in HOTELS if h['company'] == c['tag']]
        print(f'- {c["name"]} ({c["kind"]}, {partner_email(c["tag"])}): {len(hs)} otel')
        for h in hs:
            rooms = room_types(h)
            plans = rate_plans(h)
            night = today + datetime.timedelta(days=(2 - today.weekday()) % 7)  # next Wednesday
            std = nightly_price(h, 1.0, 1.0, night)
            print(f'    {h["name"]} ({h["city"]}, {h["stars"]}★): {len(rooms)} oda tipi, {len(plans)} plan, standart oda çarşamba gecesi {std} TRY'
                  + (f', yaz {nightly_price(h, 1.0, 1.0, summer_window(today)[0] + datetime.timedelta(days=2))} TRY' if h['summer'] else '')
                  + (', bazı tarihler dolu' if h['soldout'] else '') + f', foto {len(photo_plan.get(h["name"], []))}')
    for w in warnings:
        print('  [!]', w)
    if takedowns is not None:
        print_takedowns(takedowns)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--dry-run', action='store_true')
    ap.add_argument('--only', help='company tag: ' + ', '.join(c['tag'] for c in COMPANIES))
    ap.add_argument('--no-photos', action='store_true')
    ap.add_argument('--amenities-only', action='store_true',
                    help='only the amenities of the existing demo hotels (i5: every entry on 3 demo hotels)')
    ap.add_argument('--amenities-base', action='store_true',
                    help='the way back: the amenities without the i5 coverage')
    args = ap.parse_args()
    if not args.amenities_base:
        COVERAGE.update(plan_coverage(live_catalogue()))
    today = datetime.datetime.now(TZ).date()
    manifest = [] if args.no_photos else load_manifest()
    photo_plan, warnings = plan_photos(HOTELS, manifest) if manifest else ({}, [])
    takedowns = None
    if not manifest and not args.no_photos:
        warnings.append('scripts/demo-media/hotels/manifest.json yok veya boş: oteller fotoğrafsız yüklenecek')
    companies = [c for c in COMPANIES if not args.only or c['tag'] == args.only]
    if args.only and not companies:
        sys.exit('HATA: bilinmeyen şirket etiketi')
    if args.dry_run:
        dry_pw = sd.env('SEED_HOTEL_NETWORK_PASSWORD')
        if manifest and dry_pw:  # read only: the live photos, when the stack is up, give the planned take-downs
            try:
                photo_plan, warnings, takedowns = plan_photos_full(HOTELS, manifest, gather_live(dry_pw, manifest))
            except OSError:
                print('  [dry] servislere ulaşılamadı: canlı fotoğraflar okunamadı, kaldırma planı yok')
        print_plan(photo_plan, warnings, today, takedowns)
        return
    admin_email = sd.env('SEED_ADMIN_EMAIL') or sd.env('WAYLO_BOOTSTRAP_ADMIN_EMAIL')
    admin_pw = sd.env('SEED_ADMIN_PASSWORD') or sd.env('WAYLO_BOOTSTRAP_ADMIN_PASSWORD')
    pw = sd.ensure_secret('SEED_HOTEL_NETWORK_PASSWORD')
    if not (admin_email and admin_pw and pw):
        sys.exit('HATA: admin bilgisi ve SEED_HOTEL_NETWORK_PASSWORD gerekli')
    admin = sd.login(admin_email, admin_pw)
    if not admin:
        sys.exit('HATA: admin girişi')
    for w in warnings:
        print('  [!]', w)
    if manifest:  # plan again with what is live, so live covers are reserved and landmark covers get replaced
        photo_plan, warnings, takedowns = plan_photos_full(HOTELS, manifest, gather_live(pw, manifest))
        for w in warnings:
            print('  [!]', w)
        print_takedowns(takedowns)
    if args.amenities_only or args.amenities_base:
        amenities_pass(companies, pw)
        return
    shared, known = shared_scans(photo_plan), {e['scan'] for e in manifest if e.get('scan')}
    for c in companies:
        seed_company(c, pw, admin, today, photo_plan, takedowns, shared, known)


if __name__ == '__main__':
    main()
