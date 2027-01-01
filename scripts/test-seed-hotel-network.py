#!/usr/bin/env python3
"""Offline unit test (no services, no network) for the pure parts of seed-hotel-network.py (SEARCH-DISCOVERY-CONTRACT
sec. 29, D62): company and hotel lists, name rules, prices and seasons, rate plans, sold-out dates, certificate numbers,
photo plan (cover uniqueness), rule comparison.

Run: python3 scripts/test-seed-hotel-network.py
"""
import collections
import datetime
import importlib.util
import os
import re
import unittest
from unittest import mock

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('seed_hotel_network', os.path.join(HERE, 'seed-hotel-network.py'))
net = importlib.util.module_from_spec(spec)
spec.loader.exec_module(net)

TODAY = datetime.date(2026, 12, 8)
HOTELS = net.HOTELS

# Real hotel brands and chains that must never appear (sec. 29.2 list plus other big names), compared folded.
BANNED = ['rixos', 'dedeman', 'divan', 'barut', 'limak', 'titanic', 'kaya', 'voyage', 'rubi', 'gloria', 'maxx royal',
          'elite world', 'kervansaray', 'hilton', 'marriott', 'radisson', 'wyndham', 'accor', 'sheraton', 'hyatt',
          'ibis', 'novotel', 'sofitel', 'mercure', 'swissotel', 'ritz', 'four seasons', 'intercontinental', 'holiday inn',
          'best western', 'crowne', 'ramada', 'swiss', 'concorde', 'lykia', 'club med', 'tui', 'jolly', 'paloma',
          'calista', 'adam eve', 'delphin', 'nirvana', 'lara barut', 'ali bey', 'wow', 'sueno', 'orange county',
          'bellis', 'zeynep', 'cullinan', 'cornelia', 'regnum', 'kempinski', 'ciragan', 'pera palace', 'raffles',
          'park hyatt', 'w hotel', 'point hotel', 'grand tarabya', 'dogan', 'anemon', 'ramada', 'golden tulip']
# Town centres (lat, lon) for the coordinate check: every hotel must lie within about 0.2 degrees (20 km) of its town.
CENTRES = {
    'İstanbul': (41.10, 28.90), 'Antalya': (36.89, 30.70), 'Belek': (36.86, 31.05), 'Alanya': (36.54, 32.00),
    'Bodrum': (37.04, 27.43), 'Marmaris': (36.85, 28.27), 'Fethiye': (36.62, 29.12), 'Ölüdeniz': (36.55, 29.12),
    'Dalyan': (36.83, 28.64), 'İzmir': (38.42, 27.14), 'Çeşme': (38.32, 26.30), 'Alaçatı': (38.28, 26.37),
    'Göreme': (38.64, 34.83), 'Uçhisar': (38.63, 34.81), 'Ürgüp': (38.63, 34.91), 'Ankara': (39.92, 32.85),
    'Trabzon': (41.00, 39.73), 'Uzungöl': (40.62, 40.29), 'Kuşadası': (37.85, 27.26),
}
ANTALYA_PROVINCE = ('Antalya', 'Belek', 'Alanya')
SUMMER_TOWNS = ('Antalya', 'Belek', 'Alanya', 'Bodrum', 'Marmaris', 'Fethiye', 'Ölüdeniz', 'Dalyan')


def f(text):
    return net.fold(text)


class CompaniesAndHotels(unittest.TestCase):
    def test_five_companies_two_chains_three_independent(self):
        self.assertEqual(len(net.COMPANIES), 5)
        self.assertEqual(sorted(c['kind'] for c in net.COMPANIES), ['bağımsız'] * 3 + ['zincir'] * 2)
        self.assertEqual(len({c['tag'] for c in net.COMPANIES}), 5)
        for c in net.COMPANIES:
            self.assertRegex(net.partner_email(c['tag']), r'^seed-otel-[a-z]+@waylo\.test$')

    def test_about_45_hotels_and_every_hotel_has_a_company(self):
        self.assertEqual(len(HOTELS), 45)
        tags = {c['tag'] for c in net.COMPANIES}
        self.assertTrue(all(h['company'] in tags for h in HOTELS))
        self.assertTrue(all(any(h['company'] == t for h in HOTELS) for t in tags))

    def test_chain_hotels_share_the_brand_independents_do_not(self):
        for c in net.COMPANIES:
            hs = [h['name'] for h in HOTELS if h['company'] == c['tag']]
            brand = c['name'].replace(' Otelleri', '')
            if c['kind'] == 'zincir':
                self.assertTrue(all(n.startswith(brand + ' ') for n in hs), c['name'])
            else:
                self.assertFalse(any(n.startswith(brand) for n in hs), c['name'])

    def test_names_unique_and_never_a_real_brand(self):
        names = [h['name'] for h in HOTELS] + [c['name'] for c in net.COMPANIES]
        self.assertEqual(len({f(n) for n in names}), len(names))
        for n in names:
            words = ' ' + re.sub(r'[^a-z0-9 ]', ' ', f(n)) + ' '
            for b in BANNED:
                self.assertNotIn(' ' + b + ' ', words, f'{n} contains the brand {b}')

    def test_names_found_to_be_real_places_are_gone(self):
        # Bing checks of 08.12: real hotels with these (almost identical) names exist in Turkey.
        real = ['sarnic', 'hanimeli sultanahmet', 'kuledibi', 'guvercinlik cave', 'alacati yel tas', 'uzungol yayla',
                'mavi zumrut', 'mor salkim', 'lalezar', 'ay isigi']
        names = [f(h['name']) for h in HOTELS] + [f(c['name']) for c in net.COMPANIES]
        for n in names:
            for r in real:
                self.assertNotIn(r, n)

    def test_turkish_letters_not_ascii_folded(self):
        text = ' '.join(h['name'] + ' ' + h['city'] + ' ' + h['address'] + ' ' + h['desc'] for h in HOTELS)
        text += ' '.join(c['name'] for c in net.COMPANIES)
        for wrong in ('Istanbul', 'Izmir', 'Gumus', 'Cinar', 'Salkim', 'Isigi', 'Kuskonmaz', 'Sisli', 'Besiktas',
                      'Kadikoy', 'Ankara Kizilay', 'Cesme', 'Alacati', 'Urgup', 'Uchisar', 'Oludeniz', 'Kusadasi',
                      'Uzungol', 'Goreme'):
            self.assertNotIn(wrong, text)
        for h in HOTELS:
            self.assertTrue(h['desc'].endswith('.'), h['name'])
            self.assertGreater(len(h['desc']), 40)
            self.assertLess(len(h['desc']), 240)

    def test_cities_cover_the_regions_of_the_contract(self):
        c = collections.Counter(h['city'] for h in HOTELS)
        self.assertEqual(c['İstanbul'], 8)
        self.assertGreaterEqual(sum(c[x] for x in ANTALYA_PROVINCE), 8)
        self.assertGreaterEqual(c['Antalya'], 6)  # dated search for "Antalya" needs at least 6
        self.assertEqual(c['Bodrum'], 5)
        self.assertGreaterEqual(sum(c[x] for x in ('Fethiye', 'Ölüdeniz', 'Marmaris', 'Dalyan')), 5)
        self.assertEqual(c['İzmir'] + c['Çeşme'] + c['Alaçatı'], 5)
        self.assertEqual(c['Göreme'] + c['Uçhisar'] + c['Ürgüp'], 5)
        self.assertEqual(c['Ankara'], 4)
        self.assertEqual(c['Trabzon'] + c['Uzungöl'], 3)
        self.assertEqual(c['Kuşadası'], 2)

    def test_coordinates_inside_the_town(self):
        for h in HOTELS:
            lat, lon = CENTRES[h['city']]
            self.assertLess(abs(h['lat'] - lat), 0.2, h['name'])
            self.assertLess(abs(h['lon'] - lon), 0.2, h['name'])

    def test_stars_two_to_five_mostly_three_and_four(self):
        stars = [h['stars'] for h in HOTELS]
        self.assertTrue(all(2 <= s <= 5 for s in stars))
        self.assertGreaterEqual(sum(1 for s in stars if s in (3, 4)), 0.6 * len(stars))
        self.assertEqual({2, 3, 4, 5}, set(stars))
        for city in ('İstanbul', 'Antalya'):
            self.assertGreaterEqual(len({h['stars'] for h in HOTELS if h['city'] == city}), 2, city)

    def test_addresses_have_a_street_and_a_number(self):
        for h in HOTELS:
            self.assertRegex(h['address'], r'(Caddesi|Sokağı|Sokak|Bulvarı|Yolu|Mevkii|Merkezi)', h['name'])

    def test_every_valid_range_exists_for_the_star_class(self):
        for h in HOTELS:
            self.assertIn(h['stars'], net.RANGES[h['region']], h['name'])
            self.assertTrue(0 <= h['tier'] <= 1)


class RoomsAndPlans(unittest.TestCase):
    def test_two_to_four_room_types_with_sane_occupancy(self):
        for h in HOTELS:
            rooms = net.room_types(h)
            self.assertTrue(2 <= len(rooms) <= 4, h['name'])
            self.assertEqual(len({r[0] for r in rooms}), len(rooms))
            for code, name, adults, kids, occ, mult, allot in rooms:
                self.assertRegex(code, r'^[A-Z0-9_]{2,30}$')
                self.assertTrue(name and len(name) <= 120)
                self.assertTrue(adults <= occ <= adults + kids, f'{h["name"]} {code}')
                self.assertTrue(2 <= allot <= 10, f'{h["name"]} {code}')
            if h['view']:
                self.assertIn(h['view'], [r[1] for r in rooms])

    def test_one_to_three_plans_board_fits_the_hotel(self):
        for h in HOTELS:
            plans = net.rate_plans(h)
            self.assertTrue(1 <= len(plans) <= 3, h['name'])
            self.assertEqual(len({p[0] for p in plans}), len(plans))
            for code, name, meal, policy, days, factor in plans:
                self.assertRegex(code, r'^[A-Z0-9_]{2,30}$')
                self.assertIn(meal, net.MEAL_TR)
                if policy == 'FREE_CANCELLATION':
                    self.assertTrue(1 <= days <= 7, h['name'])
                else:
                    self.assertIsNone(days)
        for h in HOTELS:
            if h['meal'] in ('ALL_INCLUSIVE', 'HALF_BOARD'):
                self.assertEqual(h['region'], 'coast', h['name'])
            if h['meal'] == 'ROOM_ONLY':
                self.assertIn(h['region'], ('city', 'istanbul'), h['name'])

    def test_non_refundable_is_10_to_15_percent_cheaper_next_to_free_cancellation(self):
        found = 0
        for h in HOTELS:
            plans = net.rate_plans(h)
            if h['plans'] >= 2:
                flex, nonref = plans[0], plans[1]
                self.assertEqual(flex[3], 'FREE_CANCELLATION')
                self.assertEqual(nonref[3], 'NON_REFUNDABLE')
                self.assertEqual(flex[2], nonref[2])
                discount = 1 - nonref[5] / flex[5]
                self.assertTrue(0.10 <= discount <= 0.15, h['name'])
                found += 1
        self.assertGreater(found, 20)

    def test_both_cancellation_kinds_in_the_two_big_cities(self):
        for towns in (('İstanbul',), ANTALYA_PROVINCE):
            kinds = {p[3] for h in HOTELS if h['city'] in towns for p in net.rate_plans(h)}
            self.assertEqual(kinds, {'FREE_CANCELLATION', 'NON_REFUNDABLE'}, towns)


class Prices(unittest.TestCase):
    WED = datetime.date(2026, 12, 9)

    def test_weekday_prices_inside_the_contract_ranges(self):
        for h in HOTELS:
            lo, hi = net.RANGES[h['region']][h['stars']]
            p = net.nightly_price(h, 1.0, 1.0, self.WED if not h['summer'] else datetime.date(2026, 12, 9))
            self.assertTrue(lo - 50 <= p <= hi + 50, f'{h["name"]} {p}')
        ist = [h for h in HOTELS if h['region'] == 'istanbul']
        for h in ist:
            p = net.nightly_price(h, 1.0, 1.0, self.WED)
            if h['stars'] == 3:
                self.assertTrue(2400 <= p <= 3800, h['name'])
            if h['stars'] == 4:
                self.assertTrue(3800 <= p <= 6500, h['name'])
        for h in HOTELS:
            if h['region'] == 'cappadocia' and h['stars'] == 4:
                self.assertTrue(3500 <= net.nightly_price(h, 1.0, 1.0, self.WED) <= 6500, h['name'])

    def test_summer_towns_cost_about_1_8_times_in_july_and_august(self):
        summer = {h['name'] for h in HOTELS if h['summer']}
        self.assertEqual(summer, {h['name'] for h in HOTELS if h['city'] in SUMMER_TOWNS})
        for h in HOTELS:
            winter = net.nightly_price(h, 1.0, 1.0, datetime.date(2027, 2, 10))
            july = net.nightly_price(h, 1.0, 1.0, datetime.date(2027, 7, 14))
            if h['summer']:
                self.assertAlmostEqual(july / winter, 1.8, delta=0.05, msg=h['name'])
            else:
                self.assertEqual(july, winter, h['name'])

    def test_weekend_is_10_to_15_percent_higher(self):
        for h in HOTELS:
            wed = net.nightly_price(h, 1.0, 1.0, datetime.date(2027, 2, 10))
            sat = net.nightly_price(h, 1.0, 1.0, datetime.date(2027, 2, 13))
            self.assertTrue(1.08 <= sat / wed <= 1.17, h['name'])
            self.assertEqual(net.nightly_price(h, 1.0, 1.0, datetime.date(2027, 2, 14)), wed)  # Sunday night

    def test_prices_are_multiples_of_50_and_plan_discount_applies(self):
        h = next(x for x in HOTELS if x['plans'] >= 2)
        flex, nonref = net.rate_plans(h)[0], net.rate_plans(h)[1]
        a = net.nightly_price(h, 1.0, flex[5], self.WED)
        b = net.nightly_price(h, 1.0, nonref[5], self.WED)
        self.assertEqual(a % 50, 0)
        self.assertEqual(b % 50, 0)
        self.assertLess(b, a)

    def test_summer_window_rolls_to_next_year_after_august(self):
        self.assertEqual(net.summer_window(datetime.date(2026, 12, 8)), (datetime.date(2027, 7, 1), datetime.date(2027, 8, 31)))
        self.assertEqual(net.summer_window(datetime.date(2027, 3, 1)), (datetime.date(2027, 7, 1), datetime.date(2027, 8, 31)))
        self.assertEqual(net.summer_window(datetime.date(2027, 7, 20)), (datetime.date(2027, 7, 1), datetime.date(2027, 8, 31)))
        self.assertEqual(net.summer_window(datetime.date(2027, 9, 1)), (datetime.date(2028, 7, 1), datetime.date(2028, 8, 31)))

    def test_rate_rule_bodies(self):
        summer = next(h for h in HOTELS if h['summer'])
        plain = next(h for h in HOTELS if not h['summer'])
        sb = net.rate_rule_bodies(summer, 'rt', 'rp', 1.0, 1.0, TODAY)
        self.assertEqual([b['name'] for b in sb], ['Varsayılan fiyat', 'Yaz sezonu'])
        self.assertIsNone(sb[0]['validFrom'])
        self.assertEqual((sb[1]['validFrom'], sb[1]['validTo']), ('2027-07-01', '2027-08-31'))
        self.assertAlmostEqual(sb[1]['baseAmount'] / sb[0]['baseAmount'], 1.8, delta=0.05)
        self.assertEqual([b['name'] for b in net.rate_rule_bodies(plain, 'rt', 'rp', 1.0, 1.0, TODAY)], ['Varsayılan fiyat'])
        for b in sb:
            self.assertEqual(b['currency'], 'TRY')
            self.assertEqual(b['baseOccupancy'], 2)
            self.assertGreater(b['weekendBaseAmount'], b['baseAmount'])
            self.assertGreater(b['extraPersonAmount'], 0)
            self.assertGreater(b['reducedPersonAmount'], 0)

    def test_same_rule_compares_dates_and_amounts(self):
        body = net.rate_rule_bodies(next(h for h in HOTELS if h['summer']), 'rt', 'rp', 1.0, 1.0, TODAY)[1]
        old = dict(body, baseAmount=float(body['baseAmount']))
        self.assertTrue(net.same_rule(old, body))
        self.assertFalse(net.same_rule(dict(old, validTo='2027-08-30'), body))
        self.assertFalse(net.same_rule(dict(old, baseAmount=old['baseAmount'] + 50), body))
        self.assertFalse(net.same_rule(dict(old, validFrom=None), body))


class AmenityCoverage(unittest.TestCase):
    """i5: every catalogue entry on at least 3 demo hotels in different cities, the same every run, with a way back."""
    CAT = [('free_wifi', 'HOTEL'), ('guide_dog_welcome', 'HOTEL'), ('braille_signage', 'HOTEL'), ('hearing_loop', 'HOTEL'),
           ('visual_alarm', 'HOTEL'), ('pets_allowed', 'HOTEL'), ('accessible_room', 'ROOM'), ('kitchenette', 'ROOM')]

    def tearDown(self):
        net.COVERAGE.clear()

    def cities(self, code):
        out = set()
        for h in net.HOTELS:
            codes, rooms, *_ = net.amenities_of(h)
            if code in codes or any(code in v for v in rooms.values()):
                out.add(h['city'])
        return out

    def test_three_cities_each_deterministic(self):
        plan = net.plan_coverage(self.CAT)
        self.assertEqual(plan, net.plan_coverage(self.CAT))
        net.COVERAGE.update(plan)
        for code, _ in self.CAT:
            self.assertGreaterEqual(len(self.cities(code)), 3, code)

    def test_accessible_room_brings_its_numbers_and_base_is_the_way_back(self):
        net.COVERAGE.update(net.plan_coverage(self.CAT))
        for h in net.HOTELS:
            codes, rooms, acc, door, steps = net.amenities_of(h)
            if 'accessible_room' in rooms['STD']:
                self.assertTrue(acc and door and steps == 0, h['name'])
        net.COVERAGE.clear()
        self.assertEqual(self.cities('guide_dog_welcome'), set())


class InventoryAndSoldOut(unittest.TestCase):
    def test_horizon_at_least_120_days(self):
        self.assertGreaterEqual(net.DAYS, 120)

    def test_some_hotels_sell_out_on_a_few_weekend_dates_only(self):
        sold = [h for h in HOTELS if h['soldout']]
        self.assertTrue(5 <= len(sold) <= 12)
        for h in sold:
            dates = net.soldout_dates(h, TODAY, net.DAYS)
            self.assertTrue(1 <= len(dates) <= 16, f'{h["name"]} {len(dates)}')
            self.assertTrue(all(d.weekday() in (4, 5) for d in dates))
            self.assertTrue(all(TODAY < d < TODAY + datetime.timedelta(days=net.DAYS) for d in dates))
            self.assertEqual(dates, net.soldout_dates(h, TODAY, net.DAYS))  # stable: a second run writes nothing
        for h in HOTELS:
            if not h['soldout']:
                self.assertEqual(net.soldout_dates(h, TODAY, net.DAYS), [])

    def test_sold_out_dates_are_stable_across_days(self):
        h = next(x for x in HOTELS if x['soldout'])
        a = set(net.soldout_dates(h, TODAY, net.DAYS))
        tomorrow = TODAY + datetime.timedelta(days=1)
        b = set(net.soldout_dates(h, tomorrow, net.DAYS))
        # a calendar date keeps its state: every date that both windows cover is in both sets or in neither
        both = {d for d in a | b if tomorrow < d < TODAY + datetime.timedelta(days=net.DAYS)}
        self.assertTrue(all((d in a) == (d in b) for d in both))


class Certificates(unittest.TestCase):
    def test_numbers_have_the_ministry_shape_and_are_unique(self):
        numbers = [net.tourism_number(h) for h in HOTELS]
        self.assertEqual(len(set(numbers)), len(numbers))
        for n in numbers:
            self.assertRegex(n, r'^KTB-\d{2}-2026-\d{5}$')
        self.assertEqual(len({net.tax_number(c['name']) for c in net.COMPANIES}), 5)
        for c in net.COMPANIES:
            self.assertRegex(net.tax_number(c['name']), r'^\d{10}$')
        self.assertEqual(net.tourism_number(HOTELS[0]), net.tourism_number(HOTELS[0]))

    def test_certificates_valid_at_least_one_more_year(self):
        self.assertGreaterEqual((net.valid_until(TODAY) - TODAY).days, 366)


def manifest(counts):
    out = []
    for cat, n in counts.items():
        for i in range(n):
            out.append({'file': f'{cat}-{i:02d}.jpg', 'category': cat, 'author': 'A', 'license': 'CC0 1.0',
                        'width': 1200, 'height': 800, 'scan': f'scan-{cat}-{i:02d}'})  # same size and author on purpose
    return out


FULL = {'istanbul': 14, 'coast': 30, 'city': 12, 'mountain': 4, 'cappadocia': 8, 'room': 60, 'suite': 20, 'pool': 30,
        'lobby': 20, 'breakfast': 20, 'sea': 4}


class PhotoPlan(unittest.TestCase):
    def test_covers_unique_and_never_used_as_other_photos(self):
        plan, warnings = net.plan_photos(HOTELS, manifest(FULL))
        covers = [p[0]['file'] for p in plan.values()]
        self.assertEqual(len(covers), len(HOTELS), warnings)
        self.assertEqual(len(set(covers)), len(covers))
        others = [e['file'] for p in plan.values() for e in p[1:]]
        self.assertFalse(set(covers) & set(others))

    def test_non_cover_photo_serves_at_most_two_hotels_and_three_to_five_photos(self):
        plan, _ = net.plan_photos(HOTELS, manifest(FULL))
        use = collections.Counter(e['file'] for p in plan.values() for e in p[1:])
        self.assertTrue(all(v <= 2 for v in use.values()))
        for h in HOTELS:
            files = [e['file'] for e in plan[h['name']]]
            self.assertTrue(3 <= len(files) <= 5, h['name'])
            self.assertEqual(len(set(files)), len(files))

    def test_photos_fit_the_place(self):
        plan, _ = net.plan_photos(HOTELS, manifest(FULL))
        for h in HOTELS:
            cats = {e['category'] for e in plan[h['name']]}
            allowed = set(net.PLACE_CATS[h['region']]) | set(net.NEUTRAL_CATS) | {'pool'}
            self.assertTrue(cats <= allowed, f'{h["name"]} {cats}')
            if h['region'] in net.LANDMARK_REGIONS:  # SEARCH-DISCOVERY-CONTRACT 29.4: no landmark photo as the cover
                self.assertIn(plan[h['name']][0]['category'], net.NEUTRAL_COVER_CATS, h['name'])
            else:
                self.assertIn(plan[h['name']][0]['category'], net.PLACE_CATS[h['region']], h['name'])
            if h['region'] != 'coast':
                self.assertNotIn('pool', cats, h['name'])
        cave = [h for h in HOTELS if h['region'] == 'cappadocia']
        for h in HOTELS:
            if h not in cave:
                self.assertNotIn('cappadocia', {e['category'] for e in plan[h['name']]})

    def test_small_manifest_warns_and_still_keeps_covers_unique(self):
        small = {'istanbul': 3, 'coast': 5, 'room': 6, 'suite': 2}
        plan, warnings = net.plan_photos(HOTELS, manifest(small))
        self.assertTrue(warnings)
        covers = [p[0]['file'] for p in plan.values()]
        self.assertEqual(len(set(covers)), len(covers))
        self.assertLess(len(plan), len(HOTELS))

    def test_no_manifest_means_no_photos_and_no_crash(self):
        plan, warnings = net.plan_photos(HOTELS, [])
        self.assertEqual(plan, {})
        self.assertEqual(len(warnings), len(HOTELS))

    def test_top_up_uploads_only_what_is_missing(self):
        plan, _ = net.plan_photos(HOTELS, manifest(FULL))
        chosen = plan['Gümüş Çınar Trabzon']
        row = lambda e, status='APPROVED': {'reviewStatus': status, 'scan': e['scan'], 'rightsNote': net.photo_note(e), 'width': e.get('width'), 'height': e.get('height')}
        # nothing there yet: everything
        self.assertEqual(net.photos_to_upload([], chosen), chosen)
        # one photo there: the others, the present one is not uploaded twice
        self.assertEqual(net.photos_to_upload([row(chosen[0])], chosen), chosen[1:])
        # complete: a skip
        self.assertEqual(net.photos_to_upload([row(e) for e in chosen], chosen), [])
        # rejected photos do not count
        self.assertEqual(net.photos_to_upload([row(e, 'REJECTED') for e in chosen], chosen), chosen)
        # pending counts as present
        self.assertEqual(net.photos_to_upload([row(chosen[0], 'PENDING')], chosen), chosen[1:])

    def test_top_up_never_exceeds_the_missing_count_even_when_files_cannot_be_matched(self):
        plan, _ = net.plan_photos(HOTELS, manifest(FULL))
        chosen = plan['Gümüş Çınar Ulus']
        stranger = {'reviewStatus': 'APPROVED', 'scan': None, 'rightsNote': 'başka', 'width': 1, 'height': 1}
        self.assertEqual(len(net.photos_to_upload([stranger, stranger], chosen)), len(chosen) - 2)

    def test_istanbul_and_city_covers_are_never_landmark_photos(self):
        plan, warnings = net.plan_photos(HOTELS, manifest(FULL))
        self.assertEqual(warnings, [])
        for h in HOTELS:
            if h['region'] in ('istanbul', 'city'):
                self.assertIn(plan[h['name']][0]['category'], ('room', 'suite', 'lobby'), h['name'])
        # the landmark photos are still used, just not first
        later = {e['category'] for h in HOTELS if h['region'] in ('istanbul', 'city') for e in plan[h['name']][1:]}
        self.assertTrue(later & {'istanbul', 'city'})

    def test_live_acceptable_cover_stays_and_is_reserved_for_everyone_else(self):
        m = manifest(FULL)
        plan0, _ = net.plan_photos(HOTELS, m)
        hotel = next(h for h in HOTELS if h['region'] == 'coast')
        live_cover = plan0['Gümüş Çınar Trabzon'][0]  # a neutral photo that is some other hotel's live cover now
        plan, _ = net.plan_photos(HOTELS, m, {hotel['name']: [live_cover]})
        self.assertEqual(plan[hotel['name']][0], live_cover)
        covers = [p[0]['file'] for n, p in plan.items() if n != hotel['name']]
        self.assertNotIn(live_cover['file'], covers)
        others = [e['file'] for n, p in plan.items() for e in p[1:] if n != hotel['name']]
        self.assertNotIn(live_cover['file'], others)

    def test_live_landmark_cover_is_replaced_by_a_neutral_one_and_stays_as_a_later_photo(self):
        m = manifest(FULL)
        landmark = next(e for e in m if e['category'] == 'istanbul')
        room = next(e for e in m if e['category'] == 'room')
        hotel = next(h for h in HOTELS if h['region'] == 'istanbul')
        plan, _ = net.plan_photos(HOTELS, m, {hotel['name']: [landmark, room]})
        chosen = plan[hotel['name']]
        self.assertIn(chosen[0]['category'], ('room', 'suite', 'lobby'))
        self.assertIn(landmark, chosen[1:])
        self.assertIn(room, chosen[1:])
        self.assertNotEqual(chosen[0], room)
        self.assertEqual(len({e['file'] for e in chosen}), len(chosen))

    def test_live_cover_that_cannot_be_matched_is_kept(self):
        m = manifest(FULL)
        hotel = next(h for h in HOTELS if h['region'] == 'city')
        plan, _ = net.plan_photos(HOTELS, m, {hotel['name']: [None]})
        self.assertIsNone(plan[hotel['name']][0])  # keep: no cover is uploaded, nothing is reordered
        self.assertGreaterEqual(len(plan[hotel['name']]), 3)

    def test_live_entries_match_by_scan_hash_in_display_order(self):
        m = manifest({'room': 3})
        index = net.manifest_index(m)
        row = lambda e, order, status='APPROVED': {'reviewStatus': status, 'sortOrder': order, 'scan': e['scan'], 'rightsNote': net.photo_note(e), 'width': e['width'], 'height': e['height']}
        rows = [row(m[2], 0), row(m[0], 1), row(m[1], 2, 'REJECTED'), {'reviewStatus': 'PENDING', 'sortOrder': 3, 'scan': 'unknown', 'rightsNote': 'x', 'width': 1, 'height': 1}]
        self.assertEqual(net.live_entries(rows, index), [m[2], m[0], None])
        # same author, size and note, different file: the old note+size key would have confused these two
        self.assertNotEqual(net.photo_note(m[0]), '')
        self.assertEqual(net.live_entries([row(m[1], 0)], index), [m[1]])

    def test_cover_is_uploaded_even_when_the_hotel_is_at_its_target(self):
        plan, _ = net.plan_photos(HOTELS, manifest(FULL))
        chosen = plan['Gümüş Çınar Ulus']
        row = lambda e: {'reviewStatus': 'APPROVED', 'scan': e['scan'], 'rightsNote': net.photo_note(e), 'width': e['width'], 'height': e['height']}
        old = [dict(row(chosen[1]), sortOrder=0)] + [dict(row(e), sortOrder=i + 1) for i, e in enumerate(chosen[2:])]
        old.append({'reviewStatus': 'APPROVED', 'scan': 'eski-kapak', 'rightsNote': 'eski kapak', 'width': 1, 'height': 1, 'sortOrder': 9})
        self.assertGreaterEqual(len(old), len(chosen))  # at the target already
        self.assertEqual(net.photos_to_upload(old, chosen), [chosen[0]])

    def test_keep_cover_never_uploads_a_cover(self):
        plan, _ = net.plan_photos(HOTELS, manifest(FULL), {'Gümüş Çınar Ulus': [None]})
        chosen = plan['Gümüş Çınar Ulus']
        todo = net.photos_to_upload([{'reviewStatus': 'APPROVED', 'scan': 'bilinmeyen', 'rightsNote': 'bilinmeyen', 'width': 1, 'height': 1}], chosen)
        self.assertNotIn(None, todo)
        self.assertEqual(len(todo), len(chosen) - 1)

    def test_order_with_cover_lists_every_photo_once_and_only_when_needed(self):
        rows = [{'id': 'a', 'sortOrder': 0}, {'id': 'b', 'sortOrder': 1}, {'id': 'c', 'sortOrder': 2}]
        self.assertEqual(net.order_with_cover(rows, 'c'), ['c', 'a', 'b'])
        self.assertIsNone(net.order_with_cover(rows, 'a'))
        self.assertIsNone(net.order_with_cover(rows, None))
        self.assertIsNone(net.order_with_cover(rows, 'zzz'))
        shuffled = [rows[2], rows[0], rows[1]]
        self.assertEqual(net.order_with_cover(shuffled, 'b'), ['b', 'a', 'c'])

    def test_plan_is_deterministic(self):
        a, _ = net.plan_photos(HOTELS, manifest(FULL))
        b, _ = net.plan_photos(list(reversed(HOTELS)), list(reversed(manifest(FULL))))
        self.assertEqual({k: [e['file'] for e in v] for k, v in a.items()}, {k: [e['file'] for e in v] for k, v in b.items()})


class PhotoIdentity(unittest.TestCase):
    """Photo identity = sha256 of the JPEG bytes from the first real SOS marker to the end (synthetic JPEG bytes)."""

    @staticmethod
    def seg(marker, payload):
        return bytes([0xFF, marker]) + (len(payload) + 2).to_bytes(2, 'big') + payload

    def jpeg(self, scan, exif=b'', com=b''):
        out = b'\xff\xd8' + self.seg(0xE0, b'JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00')
        if exif:
            out += self.seg(0xE1, exif)
        if com:
            out += self.seg(0xFE, com)
        out += self.seg(0xDB, b'\x00' + bytes(range(64))) + self.seg(0xC0, b'\x08\x00\x10\x00\x10\x01\x01\x11\x00')
        out += self.seg(0xC4, b'\x00' + bytes(28)) + self.seg(0xDA, b'\x01\x01\x00\x00\x3f\x00')
        return out + scan + b'\xff\xd9'

    def test_stripping_metadata_keeps_the_identity(self):
        scan = bytes([7, 8, 9, 0xFF, 0x00, 4, 5])
        local = self.jpeg(scan, exif=b'Exif\x00\x00 camera data', com=b'a comment')
        live = self.jpeg(scan)  # what hotel-service stores: no EXIF/COM, same scan data
        self.assertEqual(net.scan_hash(local), net.scan_hash(live))
        self.assertIsNotNone(net.scan_hash(live))

    def test_an_ff_da_inside_exif_is_not_taken_for_the_scan_start(self):
        scan = bytes([1, 2, 3, 4])
        thumb = b'Exif\x00\x00' + b'\xff\xd8' + b'\xff\xda' + b'thumbnail scan' + b'\xff\xd9'
        self.assertEqual(net.scan_hash(self.jpeg(scan, exif=thumb)), net.scan_hash(self.jpeg(scan)))

    def test_different_scan_data_gives_a_different_identity_even_with_the_same_size_and_note(self):
        a, b = self.jpeg(bytes([1, 2, 3])), self.jpeg(bytes([1, 2, 4]))
        self.assertNotEqual(net.scan_hash(a), net.scan_hash(b))

    def test_not_a_jpeg_or_no_scan_gives_none(self):
        self.assertIsNone(net.scan_hash(b''))
        self.assertIsNone(net.scan_hash(b'GIF89a not a jpeg'))
        self.assertIsNone(net.scan_hash(b'\xff\xd8' + self.seg(0xE0, b'JFIF') + b'\xff\xd9'))  # no SOS before EOI
        self.assertIsNone(net.scan_hash(b'\xff\xd8' + b'\xff\xe0\xff'))  # truncated segment

    def test_with_scans_fetches_each_live_photo_once_and_ignores_rejected(self):
        net._SCANS.clear()
        calls = []
        files = {'m1': self.jpeg(bytes([1])), 'm2': self.jpeg(bytes([2]))}

        def fetch(hid, mid, token):
            calls.append(mid)
            return files.get(mid)
        rows = [{'id': 'm1', 'reviewStatus': 'APPROVED'}, {'id': 'm2', 'reviewStatus': 'PENDING'},
                {'id': 'm3', 'reviewStatus': 'REJECTED'}, {'id': 'm4', 'reviewStatus': 'APPROVED'}]
        first = net.with_scans('h', rows, 't', fetch)
        again = net.with_scans('h', rows, 't', fetch)
        self.assertEqual(first, again)
        self.assertEqual(first[0]['scan'], net.scan_hash(files['m1']))
        self.assertNotEqual(first[0]['scan'], first[1]['scan'])
        self.assertIsNone(first[2]['scan'])  # rejected: not fetched
        self.assertIsNone(first[3]['scan'])  # unreadable file: unknown
        self.assertEqual(sorted(calls), ['m1', 'm2', 'm4'])
        net._SCANS.clear()


class FakeHotelMedia:
    """In-memory stand-in for the media API of one hotel (offline test of ensure_photos)."""

    def __init__(self, files, rows):
        self.files = files  # media id -> jpeg bytes
        self.rows = rows
        self.uploads = []
        self.n = 0

    def call(self, method, path, body=None, token=None):
        if method == 'GET':
            return 200, {'data': [dict(r) for r in self.rows]}
        if method == 'POST' and '/decisions' in path:
            mid = path.split('/')[-2]
            for r in self.rows:
                if r['id'] == mid:
                    r['reviewStatus'] = 'APPROVED'
            return 200, {}
        return 404, {}

    def upload_file(self, path, hid, fpath, fields, token):
        self.n += 1
        mid = f'up{self.n}'
        self.files[mid] = FILES_BY_NAME[fpath.name]
        self.rows.append({'id': mid, 'reviewStatus': 'PENDING', 'sortOrder': len(self.rows) + 10})
        self.uploads.append(fpath.name)
        return 201, {'data': {'id': mid}}

    def must(self, method, path, body=None, token=None, ok=(200, 201)):
        for i, mid in enumerate(body['ids']):
            next(r for r in self.rows if r['id'] == mid)['sortOrder'] = i
        return {}

    def fetch(self, hid, mid, token):
        return self.files.get(mid)

    def order(self):
        return [r['id'] for r in sorted(self.rows, key=lambda r: r['sortOrder'])]


FILES_BY_NAME = {}


def jpeg_manifest(counts):
    """manifest() with real synthetic JPEG bytes: entries share author and size, only the scan data differs."""
    helper = PhotoIdentity()
    m = manifest(counts)
    for i, e in enumerate(m):
        data = helper.jpeg(f'{e["category"]}-{i}'.encode())
        FILES_BY_NAME[e['file']] = data
        e['scan'] = net.scan_hash(data)
    return m


class CoverRepair(unittest.TestCase):
    def setUp(self):
        net._SCANS.clear()
        self.m = jpeg_manifest(FULL)
        self.by_cat = {}
        for e in self.m:
            self.by_cat.setdefault(e['category'], []).append(e)

    def live_rows(self, media, entries):
        rows = []
        for i, e in enumerate(entries):
            rows.append({'id': f'live{i}', 'reviewStatus': 'APPROVED', 'sortOrder': i})
            media.files[f'live{i}'] = FILES_BY_NAME[e['file']]
        return rows

    def run_hotel(self, name, entries, plan_live):
        hotel = next(h for h in HOTELS if h['name'] == name)
        media = FakeHotelMedia({}, [])
        media.rows = self.live_rows(media, entries)
        plan, _ = net.plan_photos(HOTELS, self.m, plan_live)
        with mock.patch.object(net.sd, 'call', media.call), mock.patch.object(net.sd, 'upload_file', media.upload_file), \
                mock.patch.object(net.sd, 'must', media.must), mock.patch.object(net, 'download_media', media.fetch):
            net.ensure_photos('hid', hotel, plan[name], 'partner', 'admin')
        return plan, media

    def test_mountain_hotel_with_a_galata_cover_gets_a_mountain_or_neutral_cover(self):
        name = 'Uzungöl Çam Kokusu Evi'
        galata = self.by_cat['istanbul'][0]
        room = self.by_cat['room'][3]
        media = FakeHotelMedia({}, [])
        rows = self.live_rows(media, [galata, room])
        live = net.live_entries(net.with_scans('h', rows, 't', media.fetch), net.manifest_index(self.m))
        self.assertEqual(live, [galata, room])  # identified by scan, not by note and size
        plan, media = self.run_hotel(name, [galata, room], {name: live})
        cover = plan[name][0]
        self.assertIn(cover['category'], ('mountain', 'room', 'suite', 'lobby'))
        self.assertEqual(media.uploads[0], cover['file'])
        first_live = media.order()[0]
        self.assertEqual(net.scan_hash(media.files[first_live]), cover['scan'])  # the new cover is displayed first
        self.assertIn('live0', media.order())  # the old photo stays as a later one

    def test_two_hotels_with_the_same_live_cover_keep_it_on_one_only(self):
        dup = self.by_cat['room'][0]
        a, b = 'Gümüş Çınar Trabzon', 'Gümüş Çınar Ulus'
        live = {a: [dup], b: [dup]}
        plan, _, takedowns = net.plan_photos_full(HOTELS, self.m, live)
        covers = [p[0]['file'] for p in plan.values() if p[0] is not None]
        self.assertEqual(len(set(covers)), len(covers))
        keepers = [n for n in (a, b) if plan[n][0] == dup]
        self.assertEqual(len(keepers), 1)
        loser = b if keepers == [a] else a
        self.assertNotEqual(plan[loser][0], dup)
        # a cover is in no other hotel's gallery: the old copy on the loser is taken down, not kept as a later photo
        self.assertNotIn(dup, plan[loser][1:])
        self.assertEqual(takedowns, {loser: [dup]})

    def test_same_author_and_size_photos_are_not_confused_with_each_other(self):
        # every synthetic entry has the same author, license and size: only the scan data tells them apart
        index = net.manifest_index(self.m)
        self.assertEqual(len(index), len(self.m))
        self.assertEqual(len({(net.photo_note(e), e['width'], e['height']) for e in self.m}), 1)

    def test_a_correct_unique_live_cover_is_left_alone(self):
        name = 'Uzungöl Gölgeli Dağ Evi'
        good = self.by_cat['mountain'][0]
        extra = self.by_cat['room'][1]
        media = FakeHotelMedia({}, [])
        rows = self.live_rows(media, [good, extra])
        live = net.live_entries(net.with_scans('h', rows, 't', media.fetch), net.manifest_index(self.m))
        plan, media = self.run_hotel(name, [good, extra], {name: live})
        self.assertEqual(plan[name][0], good)
        self.assertNotIn(good['file'], media.uploads)
        self.assertEqual(media.order()[0], 'live0')

    def test_every_planned_cover_fits_its_region_and_is_unique_with_live_covers_in_the_mix(self):
        live = {}
        mix = [self.by_cat['istanbul'][0], self.by_cat['city'][0], self.by_cat['coast'][0], self.by_cat['room'][0]]
        for i, h in enumerate(sorted(HOTELS, key=lambda x: x['name'])[:12]):
            live[h['name']] = [mix[i % len(mix)], self.by_cat['room'][5]]
        plan, warnings = net.plan_photos(HOTELS, self.m, live)
        self.assertEqual(warnings, [])
        covers = [p[0]['file'] for p in plan.values()]
        self.assertEqual(len(set(covers)), len(covers))
        for h in HOTELS:
            self.assertTrue(net.cover_ok(h, plan[h['name']][0]), h['name'])


class FakeStack:
    """In-memory media API of several hotels (hid = hotel name) with a call log, for the take-down tests."""

    def __init__(self):
        self.rows = {}
        self.log = []
        self.n = 0

    def add(self, hid, entry, status='APPROVED', order=0):
        self.n += 1
        mid = f'{hid}-m{self.n}'
        self.rows[mid] = {'id': mid, 'hid': hid, 'reviewStatus': status, 'sortOrder': order, 'name': entry['file'],
                          'data': FILES_BY_NAME[entry['file']]}
        return mid

    def mine(self, hid):
        return [{k: v for k, v in r.items() if k not in ('hid', 'data', 'name')} for r in self.rows.values() if r['hid'] == hid]

    def call(self, method, path, body=None, token=None):
        if method == 'GET' and path.endswith('/media/mine'):
            return 200, {'data': self.mine(path.split('/')[3])}
        if method == 'POST' and path.endswith('/decisions'):
            mid = path.split('/')[-2]
            row = self.rows[mid]
            if body['decision'] == 'APPROVE':
                row['reviewStatus'] = 'APPROVED'
                self.log.append(('approve', mid))
            else:
                assert body['decision'] == 'REJECT' and len(body['reason']) >= 5
                assert row['reviewStatus'] in ('APPROVED', 'PENDING')
                row['reviewStatus'] = 'REJECTED'
                self.log.append(('reject', mid, row['name']))
            return 200, {}
        return 404, {}

    def upload_file(self, path, hid, fpath, fields, token):
        mid = self.add(hid, {'file': fpath.name}, 'PENDING', 100 + self.n)
        self.log.append(('upload', hid, fpath.name))
        return 201, {'data': {'id': mid}}

    def must(self, method, path, body=None, token=None, ok=(200, 201)):
        for i, mid in enumerate(body['ids']):
            self.rows[mid]['sortOrder'] = i
        self.log.append(('order', path.split('/')[3]))
        return {}

    def fetch(self, hid, mid, token):
        return self.rows[mid]['data'] if mid in self.rows else None

    def approved(self, hid):
        return [r for r in self.rows.values() if r['hid'] == hid and r['reviewStatus'] == 'APPROVED']


class TakeDowns(unittest.TestCase):
    A, B = 'Gümüş Çınar Trabzon', 'Gümüş Çınar Ulus'

    def setUp(self):
        net._SCANS.clear()
        self.m = jpeg_manifest(FULL)
        self.cat = {}
        for e in self.m:
            self.cat.setdefault(e['category'], []).append(e)
        self.stack = FakeStack()

    def network_pass(self, names):
        index = net.manifest_index(self.m)
        live = {}
        for name in names:
            rows = net.with_scans(name, self.stack.mine(name), 't', self.stack.fetch)
            entries = net.live_entries(rows, index)
            if entries:
                live[name] = entries
        plan, _, takedowns = net.plan_photos_full(HOTELS, self.m, live)
        s = self.stack
        with mock.patch.object(net.sd, 'call', s.call), mock.patch.object(net.sd, 'upload_file', s.upload_file), \
                mock.patch.object(net.sd, 'must', s.must), mock.patch.object(net, 'download_media', s.fetch):
            for name in names:
                hotel = next(h for h in HOTELS if h['name'] == name)
                net.ensure_photos(name, hotel, plan[name], 'p', 'a', takedowns.get(name, ()), net.shared_scans(plan),
                                  {e['scan'] for e in self.m})
        return plan, takedowns

    def test_a_cover_in_another_gallery_is_taken_down_after_the_top_up(self):
        room = self.cat['room']
        s = self.stack
        s.add(self.A, room[0], order=0)
        s.add(self.A, room[1], order=1)
        s.add(self.B, room[2], order=0)
        dup = s.add(self.B, room[0], order=1)
        s.add(self.B, room[3], order=2)
        plan, takedowns = self.network_pass([self.A, self.B])
        self.assertEqual(takedowns, {self.B: [room[0]]})
        kinds = [c[0] for c in s.log]
        self.assertIn('upload', kinds)
        reject_at = kinds.index('reject')
        self.assertEqual(kinds.count('reject'), 1)
        self.assertEqual(s.log[reject_at][1:], (dup, room[0]['file']))
        self.assertTrue(all(k != 'upload' and k != 'approve' for k in kinds[reject_at:]))  # take-down is last
        self.assertEqual(s.rows[dup]['reviewStatus'], 'REJECTED')
        self.assertEqual(len(s.approved(self.B)), len(plan[self.B]))  # never below the target
        self.assertEqual({r['name'] for r in s.approved(self.A)} >= {room[0]['file'], room[1]['file']}, True)  # A untouched
        self.assertTrue(any(r['name'] == room[2]['file'] and r['sortOrder'] == 0 for r in s.approved(self.B)))  # B's cover untouched

    def test_second_run_takes_nothing_down_and_changes_nothing(self):
        room = self.cat['room']
        s = self.stack
        s.add(self.A, room[0], order=0)
        s.add(self.A, room[1], order=1)
        s.add(self.B, room[2], order=0)
        s.add(self.B, room[0], order=1)
        s.add(self.B, room[3], order=2)
        self.network_pass([self.A, self.B])
        calls = len(s.log)
        _, takedowns = self.network_pass([self.A, self.B])
        self.assertEqual(takedowns, {})
        self.assertEqual(len(s.log), calls)

    def test_unknown_photos_and_covers_are_never_taken_down(self):
        room = self.cat['room']
        FILES_BY_NAME['unknown.jpg'] = PhotoIdentity().jpeg(b'not in the manifest')
        s = self.stack
        s.add(self.A, room[0], order=0)
        s.add(self.B, room[2], order=0)
        unknown = s.add(self.B, {'file': 'unknown.jpg'}, order=1)
        s.add(self.B, room[0], order=2)
        _, takedowns = self.network_pass([self.A, self.B])
        self.assertEqual(takedowns, {self.B: [room[0]]})
        self.assertEqual(s.rows[unknown]['reviewStatus'], 'APPROVED')
        self.assertEqual([c[2] for c in s.log if c[0] == 'reject'], [room[0]['file']])

    def test_a_failed_top_up_blocks_the_take_down(self):
        room = self.cat['room']
        s = self.stack
        s.add(self.A, room[0], order=0)
        s.add(self.B, room[2], order=0)
        s.add(self.B, room[0], order=1)
        s.upload_file = lambda *a, **k: (500, {})
        self.network_pass([self.A, self.B])
        self.assertEqual([c for c in s.log if c[0] == 'reject'], [])

    def test_a_non_cover_photo_stays_on_the_first_two_hotels_in_name_order(self):
        names = sorted(h['name'] for h in HOTELS)[:3]
        shared = self.cat['room'][2]
        live = {n: [self.cat['room'][10 + i], shared] for i, n in enumerate(names)}
        plan, _, takedowns = net.plan_photos_full(HOTELS, self.m, live)
        self.assertEqual(takedowns, {names[2]: [shared]})
        self.assertIn(shared, plan[names[0]])
        self.assertIn(shared, plan[names[1]])
        self.assertNotIn(shared, plan[names[2]])
        use = collections.Counter(e['file'] for p in plan.values() for e in p[1:])
        self.assertTrue(all(v <= 2 for v in use.values()))
        self.assertEqual(plan[names[0]][0], self.cat['room'][10])  # covers untouched

    def test_unknown_live_photos_are_not_planned_for_take_down(self):
        name = self.B
        plan, _, takedowns = net.plan_photos_full(HOTELS, self.m, {name: [None, None]})
        self.assertEqual(takedowns, {})
        self.assertIsNone(plan[name][0])

    def test_a_new_cover_prefers_a_photo_used_nowhere_yet(self):
        mountain = self.cat['mountain']
        coast_hotel = next(h for h in HOTELS if h['region'] == 'coast')['name']
        live = {coast_hotel: [self.cat['coast'][0], mountain[0], mountain[1], mountain[2]]}
        plan, _, takedowns = net.plan_photos_full(HOTELS, self.m, live)
        first_mountain = sorted(h['name'] for h in HOTELS if h['region'] == 'mountain')[0]
        self.assertEqual(plan[first_mountain][0], mountain[3])  # the only mountain photo nobody shows
        self.assertTrue(set(takedowns) <= {coast_hotel})
        for h in HOTELS:
            self.assertTrue(net.cover_ok(h, plan[h['name']][0]), h['name'])


class PhotoLimits(TakeDowns):
    """Too small photos are never planned, a hotel never ends above 5 live photos (SEARCH-DISCOVERY 29.4)."""
    X, Y = 'Gümüş Çınar Trabzon', 'Gümüş Çınar Ulus'

    def test_too_small_photos_are_skipped_at_load_with_one_warning_naming_the_file(self):
        import contextlib
        import io
        import json
        import pathlib
        import tempfile
        with tempfile.TemporaryDirectory() as tmp:
            d = pathlib.Path(tmp)
            helper = PhotoIdentity()
            entries = []
            for name, w, h in (('ok.jpg', 1280, 960), ('exact.jpg', 800, 600), ('wide-low.jpg', 1280, 512), ('narrow.jpg', 700, 900)):
                (d / name).write_bytes(helper.jpeg(name.encode()))
                entries.append({'file': name, 'category': 'room', 'author': 'A', 'license': 'CC0 1.0', 'width': w, 'height': h})
            (d / 'manifest.json').write_text(json.dumps(entries), encoding='utf-8')
            out = io.StringIO()
            with mock.patch.object(net, 'MEDIA_DIR', d), contextlib.redirect_stdout(out):
                loaded = net.load_manifest()
        self.assertEqual([e['file'] for e in loaded], ['ok.jpg', 'exact.jpg'])
        warned = [line for line in out.getvalue().splitlines() if 'atlandı' in line]
        self.assertEqual(len(warned), 2)
        self.assertTrue(any('wide-low.jpg' in line for line in warned) and any('narrow.jpg' in line for line in warned))

    def test_the_real_manifest_has_no_planned_photo_below_the_minimum(self):
        for e in net.load_manifest():
            self.assertFalse(net.too_small(e), e['file'])

    def rows(self, *specs):
        return [{'id': f'r{i}', 'reviewStatus': st, 'sortOrder': i, 'scan': scan} for i, (scan, st) in enumerate(specs)]

    def test_overflow_removes_the_demoted_old_cover_first_then_shared_photos_from_the_back(self):
        rows = self.rows(('old', 'APPROVED'), ('a', 'APPROVED'), ('b', 'APPROVED'), ('c', 'APPROVED'), ('d', 'APPROVED'))
        known = {'old', 'a', 'b', 'c', 'd', 'new'}
        # one new photo is coming (the new cover): 6 in total, one too many: the old cover goes
        self.assertEqual([x['scan'] for x in net.overflow_removals(rows, set(), 1, 'new', {'b', 'c'}, known)], ['old'])
        # two too many: the old cover, then the shared photo that is displayed last
        self.assertEqual([x['scan'] for x in net.overflow_removals(rows, set(), 2, 'new', {'b', 'c'}, known)], ['old', 'c'])
        # nothing to do at the limit
        self.assertEqual(net.overflow_removals(rows, set(), 0, 'new', {'b'}, known), [])

    def test_overflow_never_touches_the_cover_unknown_photos_or_the_old_cover_without_a_new_cover(self):
        rows = self.rows(('cover', 'APPROVED'), ('mystery', 'APPROVED'), ('a', 'APPROVED'), ('b', 'APPROVED'), ('c', 'APPROVED'), ('d', 'APPROVED'), ('e', 'APPROVED'))
        known = {'cover', 'a', 'b', 'c', 'd', 'e'}
        picked = [x['scan'] for x in net.overflow_removals(rows, set(), 0, 'cover', {'cover', 'mystery', 'a', 'b'}, known)]
        self.assertNotIn('cover', picked)
        self.assertNotIn('mystery', picked)
        self.assertEqual(picked, ['b', 'a'])  # 7 live, 2 too many, shared known photos from the back
        # no new cover planned: the photo shown first is the cover and stays, even when it is shared
        keep = net.overflow_removals(rows, set(), 0, None, {'cover', 'a'}, known)
        self.assertEqual([x['scan'] for x in keep], ['a'])
        # rows that are about to be taken down anyway do not count
        self.assertEqual(net.overflow_removals(rows, {'a', 'b'}, 0, 'cover', {'c'}, known), [])

    def test_demoted_landmark_cover_is_taken_down_last_and_the_hotel_ends_with_five(self):
        name = 'Gümüş Çınar Çankaya'
        s = self.stack
        landmark = self.cat['city'][0]
        old = s.add(name, landmark, order=0)
        for i in range(1, 5):
            s.add(name, self.cat['room'][i], order=i)
        plan, _ = self.network_pass([name])
        kinds = [c[0] for c in s.log]
        self.assertEqual(s.rows[old]['reviewStatus'], 'REJECTED')
        self.assertEqual(kinds.count('reject'), 1)
        self.assertEqual(kinds[-1], 'reject')  # last
        self.assertEqual(len(s.approved(name)), 5)
        first = min(s.approved(name), key=lambda r: r['sortOrder'])
        self.assertEqual(first['name'], plan[name][0]['file'])  # the new cover is displayed first
        calls = len(s.log)
        self.network_pass([name])
        self.assertEqual(len(s.log), calls)  # the second run changes nothing

    def test_a_hotel_above_five_today_loses_only_a_shared_photo_and_keeps_its_cover(self):
        s = self.stack
        room = self.cat['room']
        s.add(self.X, room[20], order=0)
        for i, n in enumerate((21, 22, 23, 24, 25), start=1):
            s.add(self.X, room[n], order=i)
        s.add(self.Y, room[30], order=0)
        s.add(self.Y, room[25], order=1)  # room[25] is on both hotels
        self.network_pass([self.X, self.Y])
        x_names = {r['name'] for r in s.approved(self.X)}
        self.assertEqual(len(s.approved(self.X)), 5)
        self.assertNotIn(room[25]['file'], x_names)
        self.assertIn(room[20]['file'], x_names)
        self.assertIn(room[25]['file'], {r['name'] for r in s.approved(self.Y)})


if __name__ == '__main__':
    unittest.main()
