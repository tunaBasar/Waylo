#!/usr/bin/env python3
"""Unit test (no services needed) for the vertical default commission logic of seed-demo.py (D63).

Run: python3 scripts/test-seed-default-commissions.py
"""
import importlib.util
import os
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('seed_demo', os.path.join(HERE, 'seed-demo.py'))
seed = importlib.util.module_from_spec(spec)
spec.loader.exec_module(seed)


class DefaultCommissions(unittest.TestCase):
    def test_defaults_are_hotel_car_bus_and_never_flight(self):
        self.assertEqual(dict(seed.DEFAULT_COMMISSIONS), {'HOTEL': 0.1, 'CAR': 0.1, 'BUS': 0.08})

    def test_empty_list_creates_all_three(self):
        self.assertEqual([v for v, _ in seed.missing_default_commissions([])], ['HOTEL', 'CAR', 'BUS'])

    def test_existing_default_is_skipped_but_organisation_rows_do_not_count(self):
        rates = [
            {'vertical': 'HOTEL', 'supplierOrganizationId': None, 'rate': 0.12},
            {'vertical': 'CAR', 'supplierOrganizationId': 'org-1', 'rate': 0.2},
            {'vertical': 'FLIGHT', 'supplierOrganizationId': None, 'rate': 0.08},
        ]
        self.assertEqual([v for v, _ in seed.missing_default_commissions(rates)], ['CAR', 'BUS'])

    def test_all_present_means_nothing_to_do(self):
        rates = [{'vertical': v, 'supplierOrganizationId': None, 'rate': r} for v, r in seed.DEFAULT_COMMISSIONS]
        self.assertEqual(seed.missing_default_commissions(rates), [])


if __name__ == '__main__':
    unittest.main()
