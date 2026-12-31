import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/hotel-reports.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const { reportLines, leadTimeLabel, monthOptions } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

const r = {
  month: '2027-03', hotelIds: ['h'], availableNights: 279, wayloSoldNights: 4, ownSoldNights: 4, soldNights: 8, occupancyPercent: 2.9,
  guestPaidRevenue: [{ currency: 'TRY', amount: 6000 }], guestPaidPerSoldNight: [{ currency: 'TRY', amount: 1500 }],
  guestPaidPerAvailableNight: [{ currency: 'TRY', amount: 21.51 }], wayloBookings: 2, cancellations: 1, leadTime: [],
};

test('every line has a formula and money says who paid', () => {
  const lines = reportLines(r);
  assert.ok(lines.every(l => l.formula.length > 10));
  const rev = lines.find(l => l.key === 'revenue');
  assert.match(rev.label, /Konuğun ödediği/);
  assert.match(rev.label, /komisyon düşülmeden/);
  assert.equal(lines.find(l => l.key === 'occupancy').value, '%2,9');
});

test('lead time labels and months', () => {
  assert.equal(leadTimeLabel({ key: '91+', fromDays: 91, toDays: null, bookings: 0 }), '91 gün ve daha önce');
  assert.equal(leadTimeLabel({ key: '2-7', fromDays: 2, toDays: 7, bookings: 0 }), '2-7 gün önce');
  const m = monthOptions('2027-01-15');
  assert.ok(m.some(x => x.value === '2027-01' && x.label === 'Ocak 2027'));
  assert.ok(m.some(x => x.value === '2026-12' && x.label === 'Aralık 2026'));
});
