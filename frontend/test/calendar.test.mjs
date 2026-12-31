import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const src = await readFile(new URL('../src/components/calendar/calendar-utils.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const m = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);

test('month cells start on Monday and carry every day', () => {
  // 1 December 2026 is a Tuesday: one blank, then 31 days
  const cells = m.monthCells({ year: 2026, month: 12 });
  assert.equal(cells.length, 32);
  assert.equal(cells[0], null);
  assert.equal(cells[1], '2026-12-01');
  assert.equal(cells[31], '2026-12-31');
  // 1 February 2027 is a Monday: no blanks, 28 days
  const feb = m.monthCells({ year: 2027, month: 2 });
  assert.equal(feb.length, 28);
  assert.equal(feb[0], '2027-02-01');
});

test('days outside min and max are blank', () => {
  const cells = m.monthCells({ year: 2026, month: 12 }, '2026-12-10', '2026-12-20').filter(Boolean);
  assert.equal(cells[0], '2026-12-10');
  assert.equal(cells.at(-1), '2026-12-20');
  assert.equal(cells.length, 11);
});

test('month arithmetic crosses years and titles are Turkish', () => {
  assert.deepEqual(m.addMonths({ year: 2026, month: 12 }, 1), { year: 2027, month: 1 });
  assert.deepEqual(m.addMonths({ year: 2026, month: 1 }, -1), { year: 2025, month: 12 });
  assert.equal(m.monthTitle({ year: 2026, month: 12 }), 'Aralık 2026');
  assert.equal(m.monthTitle({ year: 2026, month: 2 }), 'Şubat 2026');
  assert.equal(m.compareYm({ year: 2027, month: 1 }, { year: 2026, month: 12 }), 1);
});

test('dd.MM.yyyy round trip, invalid dates are rejected', () => {
  assert.equal(m.formatDmy('2026-12-01'), '01.12.2026');
  assert.equal(m.formatDm('2026-12-01'), '01.12');
  assert.equal(m.parseDmy('01.12.2026'), '2026-12-01');
  assert.equal(m.parseDmy('1.2.2027'), '2027-02-01');
  assert.equal(m.parseDmy('31.02.2026'), null);
  assert.equal(m.parseDmy('10/02/2027'), '2027-02-10');
  assert.equal(m.parseDmy('10-2-2027'), '2027-02-10');
  assert.equal(m.formatDmy('2027-02-10'), '10.02.2027');
  assert.equal(m.formatDmy('2027-02-10', (s, v) => s.replace('{day}.{month}.{year}', '{day}/{month}/{year}').replace(/\{(\w+)\}/g, (a, k) => String(v[k]))), '10/02/2027');
  assert.equal(m.parseDmy('2026-12-01'), null);
  assert.equal(m.parseIso('2026-13-01'), null);
});

test('range bands', () => {
  assert.equal(m.rangeBand('2026-12-01', '2026-12-01', '2026-12-04'), 'start');
  assert.equal(m.rangeBand('2026-12-03', '2026-12-01', '2026-12-04'), 'middle');
  assert.equal(m.rangeBand('2026-12-04', '2026-12-01', '2026-12-04'), 'end');
  assert.equal(m.rangeBand('2026-12-05', '2026-12-01', '2026-12-04'), null);
  assert.equal(m.rangeBand('2026-12-02', '2026-12-01', null), null);
  assert.equal(m.rangeBand('2026-12-02', null, null), null);
});

test('keyboard moves', () => {
  assert.equal(m.moveDay('2026-12-10', 'ArrowRight'), '2026-12-11');
  assert.equal(m.moveDay('2026-12-10', 'ArrowLeft'), '2026-12-09');
  assert.equal(m.moveDay('2026-12-10', 'ArrowDown'), '2026-12-17');
  assert.equal(m.moveDay('2026-12-10', 'ArrowUp'), '2026-12-03');
  assert.equal(m.moveDay('2026-12-10', 'Home'), '2026-12-07'); // Thursday -> Monday
  assert.equal(m.moveDay('2026-12-10', 'End'), '2026-12-13');
  assert.equal(m.moveDay('2026-01-31', 'PageDown'), '2026-02-28');
  assert.equal(m.moveDay('2026-12-10', 'x'), null);
  assert.equal(m.clampIso('2026-11-01', '2026-12-01', '2026-12-31'), '2026-12-01');
});

test('price chips use dot thousands, never the compact B form', () => {
  assert.equal(m.priceChip(3680), '₺3.680');
  assert.equal(m.priceChip(3679.6), '₺3.680');
  assert.equal(m.priceChip(950), '₺950');
  assert.equal(m.priceChip(1250000), '₺1.250.000');
  assert.equal(m.priceChip(120, 'EUR'), '€120');
});

test('cheapest nights stand out only when prices differ', () => {
  const prices = { '2026-12-01': 3680, '2026-12-02': 3240, '2026-12-03': 3240, '2026-12-04': 4120 };
  const dates = Object.keys(prices);
  assert.deepEqual([...m.cheapestDates(prices, dates)].sort(), ['2026-12-02', '2026-12-03']);
  assert.equal(m.cheapestDates({ a: 100, b: 100 }, ['a', 'b']).size, 0);
  assert.equal(m.cheapestDates({}, ['a']).size, 0);
});

test('night totals and the summary line', () => {
  const prices = { '2026-12-01': 3680, '2026-12-02': 3680, '2026-12-03': 3680 };
  assert.deepEqual(m.nightsTotal(prices, '2026-12-01', '2026-12-04'), { nights: 3, total: 11040, complete: true });
  assert.equal(m.nightsTotal(prices, '2026-12-01', '2026-12-05').complete, false);
  assert.equal(m.rangeSummary('2026-12-01', '2026-12-04'), '3 gece · 01.12 - 04.12');
});

test('12.17 the popover opens on a month that can be chosen', () => {
  // start 1 March 2027, today December 2026: "Bitiş" opens on March, not December
  assert.deepEqual(m.openMonth('', '2026-12-31', '2027-03-01', null), { year: 2027, month: 3 });
  // a value wins, no min means today, a maximum before today clamps down
  assert.deepEqual(m.openMonth('2027-05-10', '2026-12-31', '2027-03-01', null), { year: 2027, month: 5 });
  assert.deepEqual(m.openMonth('', '2026-12-31', null, null), { year: 2026, month: 12 });
  assert.deepEqual(m.openMonth('', '2026-12-31', null, '2026-06-30'), { year: 2026, month: 6 });
  // a value outside the limits is clamped as well
  assert.deepEqual(m.openMonth('2026-01-01', '2026-12-31', '2027-03-01', null), { year: 2027, month: 3 });
});
