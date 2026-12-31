#!/usr/bin/env python3
"""Offline unit test for check-entity-columns.py: the rental_returns.pickup_fuel bug of 31.12.2026 (SMALLINT column,
Integer field) is found, the @JdbcTypeCode fix and the other type rules behave.

Run: python3 scripts/test-check-entity-columns.py
"""
import importlib.util
import os
import pathlib
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('check_entity_columns', os.path.join(HERE, 'check-entity-columns.py'))
chk = importlib.util.module_from_spec(spec)
spec.loader.exec_module(chk)

MIGRATION = '''-- returns
CREATE TABLE rental_returns (
    id            UUID PRIMARY KEY,
    pickup_fuel   SMALLINT NOT NULL,
    km            INTEGER,
    big           BIGINT,
    code          CHAR(3)
);
'''
LATER = 'ALTER TABLE rental_returns ADD COLUMN return_fuel SMALLINT;\n'


def entity(fields):
    return ('package x;\n@Entity\n@Table(name = "rental_returns")\npublic class RentalReturn {\n'
            + '\n'.join('    ' + f for f in fields) + '\n}\n')


class CheckEntityColumnsTest(unittest.TestCase):
    def run_on(self, fields):
        with tempfile.TemporaryDirectory() as root:
            svc = pathlib.Path(root, 'car-rental-service')
            mig = svc / 'src/main/resources/db/migration'
            mig.mkdir(parents=True)
            (mig / 'V13__returns.sql').write_text(MIGRATION, encoding='utf-8')
            (mig / 'V14__more.sql').write_text(LATER, encoding='utf-8')
            java = svc / 'src/main/java/x'
            java.mkdir(parents=True)
            (java / 'RentalReturn.java').write_text(entity(fields), encoding='utf-8')
            return chk.findings(root)

    def test_bug_is_found(self):
        out = self.run_on(['@Column(name = "pickup_fuel") public Integer pickupFuel;',
                           '@Column(name = "return_fuel") public Integer returnFuel;'])
        self.assertEqual(2, len(out), out)
        self.assertIn('rental_returns.pickup_fuel is SMALLINT (V13__returns.sql)', out[0])
        self.assertIn('rental_returns.return_fuel is SMALLINT (V14__more.sql)', out[1])

    def test_fix_passes(self):
        self.assertEqual([], self.run_on([
            '@JdbcTypeCode(SqlTypes.SMALLINT) @Column(name = "pickup_fuel") public Integer pickupFuel;',
            'private Short returnFuel;',
            'private Integer km;',
            'private Long big;',
            '@JdbcTypeCode(SqlTypes.CHAR) private String code;']))

    def test_other_rules(self):
        out = self.run_on(['private Long km;', 'private Integer big;', 'private Integer code;', '@Transient private Integer pickupFuel;'])
        self.assertEqual(3, len(out), out)
        self.assertEqual([], self.run_on(['private String code;']))

    def test_repository_is_clean(self):
        self.assertEqual([], chk.findings(os.path.dirname(HERE)))


if __name__ == '__main__':
    unittest.main()
