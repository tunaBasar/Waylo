import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const src = await readFile(new URL('../src/lib/upcoming-trips.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const { rewireShortDate } = await import('./_i18n.mjs');
const m = await import(`data:text/javascript;base64,${Buffer.from(await rewireShortDate(js)).toString('base64')}`);

const now = new Date('2026-12-03T12:00:00Z');
const hotel = (id, status, range, extra = {}) => ({
  id, status, currency: 'TRY', totalAmount: 100, createdAt: '2026-11-01T10:00:00',
  items: [{ vertical: 'HOTEL', description: `${range}, 3 gece, 1 oda` }], ...extra,
});

test('istanbulToday uses the Istanbul calendar day', () => {
  assert.equal(m.istanbulToday(new Date('2026-12-03T22:30:00Z')), '2026-12-04');
  assert.equal(m.istanbulToday(new Date('2026-12-03T10:00:00Z')), '2026-12-03');
});

test('cancelled, expired and past orders are dropped', () => {
  const orders = [
    hotel('a', 'CANCELLED', '2026-12-10-2026-12-13'),
    hotel('b', 'EXPIRED', '2026-12-10-2026-12-13'),
    hotel('c', 'CONFIRMED', '2026-12-01-2026-12-02'),
    hotel('d', 'CONFIRMED', '2026-12-10-2026-12-13'),
  ];
  assert.deepEqual(m.upcomingTrips(orders, now).map(t => t.id), ['d']);
});

test('an order starting today stays, a pending order needs a valid hold', () => {
  const orders = [
    hotel('today', 'CONFIRMED', '2026-12-03-2026-12-05'),
    hotel('held', 'PENDING', '2026-12-08-2026-12-09', { holdExpiresAt: '2026-12-03T12:10:00Z' }),
    hotel('lapsed', 'PENDING', '2026-12-08-2026-12-09', { holdExpiresAt: '2026-12-03T11:00:00Z' }),
    hotel('nohold', 'PENDING', '2026-12-08-2026-12-09'),
  ];
  const trips = m.upcomingTrips(orders, now);
  assert.deepEqual(trips.map(t => t.id), ['today', 'held']);
  assert.equal(trips[1].statusLabel, 'Ödeme bekliyor');
  assert.equal(trips[0].statusLabel, 'Onaylandı');
});

test('sorted soonest first, at most three, dates as dd.MM.yyyy', () => {
  const orders = ['2026-12-20', '2026-12-05', '2026-12-12', '2026-12-30', '2026-12-08']
    .map((d, i) => hotel(`o${i}`, 'CONFIRMED', `${d}-${d.slice(0, 8)}${String(Number(d.slice(8)) + 1).padStart(2, '0')}`));
  const trips = m.upcomingTrips(orders, now);
  assert.equal(trips.length, 3);
  assert.deepEqual(trips.map(t => t.startDate), ['2026-12-05', '2026-12-08', '2026-12-12']);
  assert.equal(trips[0].dateText, '05.12.2026 - 06.12.2026');
  assert.equal(trips[0].summary, '3 gece, 1 oda');
});

test('flight and car items give their own start days, extra items add to the summary', () => {
  const flight = { id: 'f', status: 'CONFIRMED', currency: 'TRY', totalAmount: 1, createdAt: '', items: [
    { vertical: 'FLIGHT', description: 'IST-AYT', flight: { departureAt: '2026-12-09T08:00:00', arrivalAt: '2026-12-09T09:25:00' } },
    { vertical: 'CAR', description: 'Fiat Egea', pickupAt: '2026-12-09T12:00:00', returnAt: '2026-12-12T10:00:00' },
  ] };
  const [t] = m.upcomingTrips([flight], now);
  assert.equal(t.dateText, '09.12.2026 - 12.12.2026');
  assert.equal(t.summary, 'IST-AYT +1');
});

test('no items or no readable date means no trip', () => {
  assert.deepEqual(m.upcomingTrips([{ id: 'x', status: 'CONFIRMED', currency: 'TRY', totalAmount: 1, createdAt: '' }], now), []);
});
