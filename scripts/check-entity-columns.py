#!/usr/bin/env python3
"""Static check: integer and CHAR columns of the Flyway migrations against the Java types of the entities.

Hibernate's ddl-auto=validate refuses to start a service when, for example, a SMALLINT column is mapped to an Integer
field (car-rental-service, 31.12.2026: rental_returns.pickup_fuel). This finds the same class of error on every push,
without a database. A field with @JdbcTypeCode, columnDefinition or @Transient is left to the author.

Rules: SMALLINT needs Short; INTEGER must not be Long or Short; BIGINT needs Long; CHAR(n) needs String or Character
(Hibernate 6 treats CHAR and VARCHAR as compatible, so a String on CHAR(n) is fine).

Run: python3 scripts/check-entity-columns.py   (exit 1 on a finding)
"""
import glob
import os
import re
import sys

TYPES = r'(SMALLINT|INTEGER|INT|BIGINT|CHAR\(\d+\)|NUMERIC[^ ,;]*|DOUBLE PRECISION|REAL)'


def snake(s):
    return re.sub(r'(?<!^)(?=[A-Z])', '_', s).lower()


def _version(path):
    m = re.search(r'V(\d+)', os.path.basename(path))
    return int(m.group(1)) if m else 0


def columns(svc_dir):
    """(table, column) -> (SQL type, migration file), the last migration wins."""
    cols = {}
    for f in sorted(glob.glob(os.path.join(svc_dir, 'src/main/resources/db/migration/*.sql')), key=_version):
        s = re.sub(r'--[^\n]*', '', open(f, encoding='utf-8').read())
        for m in re.finditer(r'CREATE TABLE (?:IF NOT EXISTS )?(\w+)\s*\((.*?)\n\)', s, re.S | re.I):
            for line in m.group(2).split('\n'):
                k = re.match(r'\s*(\w+)\s+' + TYPES + r'(?!\w)', line, re.I)
                if k:
                    cols[(m.group(1).lower(), k.group(1).lower())] = (k.group(2).upper(), os.path.basename(f))
        for m in re.finditer(r'ALTER TABLE (?:IF EXISTS )?(?:ONLY )?(\w+)(.*?);', s, re.S | re.I):
            for k in re.finditer(r'ADD COLUMN (?:IF NOT EXISTS )?(\w+)\s+' + TYPES + r'(?!\w)', m.group(2), re.I):
                cols[(m.group(1).lower(), k.group(1).lower())] = (k.group(2).upper(), os.path.basename(f))
            for k in re.finditer(r'ALTER COLUMN (\w+) (?:SET DATA )?TYPE (\w+(?:\(\d+\))?)', m.group(2), re.I):
                cols[(m.group(1).lower(), k.group(1).lower())] = (k.group(2).upper(), os.path.basename(f))
    return cols


FIELD = re.compile(r'((?:@[\w.]+(?:\([^;{}]*?\))?\s*)*)(?:public|private|protected)\s+(?:final\s+)?(\w+)\s+(\w+)\s*(?:=[^;]*)?;')


def ok(db, ty):
    if db == 'SMALLINT':
        return ty in ('Short', 'short')
    if db in ('INTEGER', 'INT'):
        return ty not in ('Long', 'long', 'Short', 'short')
    if db == 'BIGINT':
        return ty in ('Long', 'long')
    if db.startswith('CHAR('):
        # Hibernate 6 validates CHAR and VARCHAR as one family: a String on CHAR(n) starts (rentals.currency, V4)
        return ty in ('String', 'Character', 'char')
    return True


def findings(root):
    out = []
    for mig in sorted(glob.glob(os.path.join(root, '*/src/main/resources/db/migration'))):
        svc_dir = mig.split('/src/main/')[0]
        svc = os.path.basename(svc_dir)
        cols = columns(svc_dir)
        for j in sorted(glob.glob(os.path.join(svc_dir, 'src/main/java/**/*.java'), recursive=True)):
            t = open(j, encoding='utf-8').read()
            if '@Entity' not in t:
                continue
            tb = re.search(r'@Table\(\s*name\s*=\s*"(\w+)"', t)
            if not tb:
                continue
            for m in FIELD.finditer(t):
                ann, ty, name = m.groups()
                c = re.search(r'name\s*=\s*"(\w+)"', ann)
                col = (c.group(1) if c else snake(name)).lower()
                d = cols.get((tb.group(1).lower(), col))
                if not d or 'JdbcTypeCode' in ann or 'columnDefinition' in ann or '@Transient' in ann:
                    continue
                if not ok(d[0], ty):
                    out.append(f'{svc}: {tb.group(1)}.{col} is {d[0]} ({d[1]}) but {os.path.basename(j)} maps it as {ty}')
    return out


def main():
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    found = findings(root)
    for f in found:
        print('ENTITY COLUMN: ' + f)
    if found:
        print(f'{len(found)} finding(s). Change the Java type or add @JdbcTypeCode(SqlTypes.<type>) to the field.')
        return 1
    print('check-entity-columns: OK')
    return 0


if __name__ == '__main__':
    sys.exit(main())
