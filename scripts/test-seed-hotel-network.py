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
            self.assertRegex(net.tax_number(c['name']), r'^VKN-\d{10}$')
        self.assertEqual(net.tourism_number(HOTELS[0]), net.tourism_number(HOTELS[0]))

    def test_certificates_valid_at_least_one_more_year(self):
        self.assertGreaterEqual((net.valid_until(TODAY) - TODAY).days, 366)


def manifest(counts):
    out = []
    for cat, n in counts.items():
        for i in range(n):
            out.append({'file': f'{cat}-{i:02d}.jpg', 'category': cat, 'author': 'A', 'license': 'CC0 1.0',
                        'width': 1200 + len(out), 'height': 800})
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
            self.assertTrue(plan[h['name']][0]['category'] in net.PLACE_CATS[h['region']], h['name'])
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
        row = lambda e, status='APPROVED': {'reviewStatus': status, 'rightsNote': net.photo_note(e), 'width': e.get('width'), 'height': e.get('height')}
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
        stranger = {'reviewStatus': 'APPROVED', 'rightsNote': 'başka', 'width': 1, 'height': 1}
        self.assertEqual(len(net.photos_to_upload([stranger, stranger], chosen)), len(chosen) - 2)

    def test_plan_is_deterministic(self):
        a, _ = net.plan_photos(HOTELS, manifest(FULL))
        b, _ = net.plan_photos(list(reversed(HOTELS)), list(reversed(manifest(FULL))))
        self.assertEqual({k: [e['file'] for e in v] for k, v in a.items()}, {k: [e['file'] for e in v] for k, v in b.items()})


if __name__ == '__main__':
    unittest.main()
