import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const transpile = (source) => ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
}).outputText;
const dataUrl = (js) => `data:text/javascript;base64,${Buffer.from(js).toString('base64')}`;
const src = (name) => readFile(new URL(`../src/lib/${name}.ts`, import.meta.url), 'utf8');

// trip-timeline imports the cart's own helpers (cart-display, service-fee): load those real modules too.
const displayUrl = dataUrl(transpile(await src('cart-display')));
const feeUrl = dataUrl(transpile(await src('service-fee')));
const source = (await src('trip-timeline'))
  .replace(/from '\.\/cart-display'/, `from '${displayUrl}'`)
  .replace(/from '\.\/service-fee'/, `from '${feeUrl}'`);
const m = await import(dataUrl(transpile(source)));
const { buildTimeline, dateRangeText, summaryLine, hasTripPlan, cartWhen, istanbulLocal } = m;

const hotel = {
  id: 'h', vertical: 'HOTEL', label: 'Kaleiçi Pansiyon - Standart Oda',
  stay: { checkIn: '2026-12-20', checkOut: '2026-12-22' }, amount: 6000, currency: 'TRY', request: { quoteId: 'q' },
};
const out = {
  id: 'f1', vertical: 'FLIGHT', label: 'PC2036 IST -> AYT, 2 yolcu', amount: 3000, currency: 'TRY', request: {},
  trip: { flightNumber: 'PC2036', departureDate: '2026-12-20', passengers: 2 },
  when: { departAt: '2026-12-20T08:45', arriveAt: '2026-12-20T10:05', from: 'IST', to: 'AYT' },
};
const back = {
  id: 'f2', vertical: 'FLIGHT', label: 'PC2037 AYT -> IST, 2 yolcu', amount: 2500, currency: 'TRY', request: {},
  trip: { flightNumber: 'PC2037', departureDate: '2026-12-22', passengers: 2 },
  when: { departAt: '2026-12-22T18:20', arriveAt: '2026-12-22T19:35', from: 'AYT', to: 'IST' },
};
const car = {
  id: 'c', vertical: 'CAR', label: 'Fiat Egea veya benzeri, 20.12.2026 11:00 - 22.12.2026 16:00', place: 'Antalya Havalimanı',
  amount: 980, currency: 'TRY', request: { pickupAt: '2026-12-20T11:00', returnAt: '2026-12-22T16:00' },
};

test('hotel only: check-in/out with default times, middle day is free', () => {
  const t = buildTimeline([hotel]);
  assert.deepEqual(t.days.map(d => d.date), ['2026-12-20', '2026-12-21', '2026-12-22']);
  assert.equal(t.days[0].rows[0].kind, 'CHECK_IN');
  assert.equal(t.days[0].rows[0].time, '14:00');
  assert.equal(t.days[0].rows[0].defaultTime, true);
  assert.equal(t.days[0].rows[0].subtitle, 'Kaleiçi Pansiyon');
  assert.equal(t.days[1].free, true);
  assert.equal(t.days[2].rows[0].kind, 'CHECK_OUT');
  assert.equal(t.days[2].rows[0].time, '12:00');
  assert.equal(t.nights, 2);
  assert.equal(t.days[0].label, 'Pazar, 20 Aralık');
  assert.deepEqual(t.total, { amount: 6000, currency: 'TRY' });
});

test('hotel own times are used and not marked default', () => {
  const t = buildTimeline([hotel], { hotelTimes: { checkIn: '15:00', checkOut: '11:00' } });
  assert.equal(t.days[0].rows[0].time, '15:00');
  assert.equal(t.days[0].rows[0].defaultTime, false);
  assert.equal(t.days[2].rows[0].time, '11:00');
  assert.equal(t.days[2].rows[0].defaultTime, false);
});

test('hotel + outbound/return flight + car: sorted by time, party size, summary, total with the cart fee', () => {
  const t = buildTimeline([car, back, hotel, out]);
  assert.deepEqual(t.days[0].rows.map(r => r.kind), ['FLIGHT', 'CAR_PICKUP', 'CHECK_IN']);
  assert.equal(t.days[0].rows[0].title, 'Uçuş IST → AYT');
  assert.equal(t.days[0].rows[0].subtitle, 'PC2036 · 1 sa 20 dk');
  assert.equal(t.days[0].rows[0].time, '08:45');
  assert.equal(t.days[0].rows[1].subtitle, 'Fiat Egea veya benzeri · Antalya Havalimanı');
  assert.equal(t.days[0].rows[1].time, '11:00');
  assert.deepEqual(t.days[2].rows.map(r => r.kind), ['CHECK_OUT', 'CAR_RETURN', 'FLIGHT']);
  assert.equal(t.partySize, 2);
  assert.equal(summaryLine(t), '20-22 Aralık · 2 kişi · 3 gün');
  assert.deepEqual(t.total, { amount: 12480, currency: 'TRY' });
  assert.equal(t.budget.length, 4);
  assert.equal(t.days[2].rows[1].title, 'Araç teslim');
  assert.equal(t.days[0].rows[1].title, 'Araç alış');
  assert.equal(t.serviceFee, 0);
  // As the cart: per passenger-leg, one leg per flight item without flightPassengers.
  const withFee = buildTimeline([car, back, hotel, out], { feePerPassenger: 49 });
  assert.equal(withFee.serviceFee, 98);
  assert.deepEqual(withFee.total, { amount: 12578, currency: 'TRY' });
  const group = { ...out, request: { flightPassengers: [{}, {}] } };
  assert.equal(buildTimeline([hotel, group], { feePerPassenger: 49 }).serviceFee, 98);
  assert.equal(hasTripPlan([hotel, car]), true);
  assert.equal(hasTripPlan([hotel]), false);
  assert.equal(hasTripPlan([car, out]), false);
});

test('web flight without when: route and number from the label, placed on its trip date without a time, or undated', () => {
  const web = { ...out, when: undefined };
  const t = buildTimeline([hotel, web]);
  const row = t.days[0].rows.find(r => r.kind === 'FLIGHT');
  assert.equal(row.time, null);
  assert.equal(row.title, 'Uçuş IST → AYT');
  assert.equal(row.subtitle, 'PC2036');
  const bare = { id: 'x', vertical: 'FLIGHT', label: 'TK1 IST -> ESB', amount: null, currency: null, request: {} };
  const t2 = buildTimeline([hotel, bare]);
  assert.equal(t2.undated.length, 1);
  assert.equal(t2.total, null);
});

test('bus leg with company and duration; web bus without when is undated', () => {
  const bus = {
    id: 'b', vertical: 'BUS', label: 'İstanbul - Antalya koltuk 3, 4', place: 'Kamil Koç', amount: 900, currency: 'TRY', request: {},
    when: { departAt: '2026-12-19T22:00', arriveAt: '2026-12-20T07:30', from: 'İstanbul', to: 'Antalya' },
  };
  const t = buildTimeline([hotel, bus]);
  assert.equal(t.days[0].date, '2026-12-19');
  assert.equal(t.days[0].rows[0].kind, 'BUS');
  assert.equal(t.days[0].rows[0].title, 'Otobüs İstanbul → Antalya');
  assert.equal(t.days[0].rows[0].subtitle, 'Kamil Koç · 9 sa 30 dk');
  assert.equal(t.days[0].rows[0].time, '22:00');
  assert.equal(t.dayCount, 4);
  const t2 = buildTimeline([hotel, { ...bus, when: undefined }]);
  assert.equal(t2.undated[0].title, 'Otobüs İstanbul → Antalya');
  assert.equal(t2.undated[0].subtitle, 'Kamil Koç');
});

test('cartWhen: Istanbul local times from zoned or local server times, undefined without a departure', () => {
  assert.equal(istanbulLocal('2026-12-20T05:45:00Z'), '2026-12-20T08:45');
  assert.equal(istanbulLocal('2026-12-20T08:45:00+03:00'), '2026-12-20T08:45');
  assert.equal(istanbulLocal('2026-12-19T22:00:00'), '2026-12-19T22:00');
  assert.equal(istanbulLocal('bad'), null);
  assert.deepEqual(cartWhen('2026-12-20T05:45:00Z', '2026-12-20T07:05:00Z', 'IST', 'AYT'),
    { departAt: '2026-12-20T08:45', arriveAt: '2026-12-20T10:05', from: 'IST', to: 'AYT' });
  assert.equal(cartWhen(null, null, 'IST', 'AYT'), undefined);
  // A built web flight item with when gets its time and duration on the timeline.
  const web = { ...out, when: cartWhen('2026-12-20T05:45:00Z', '2026-12-20T07:05:00Z', 'IST', 'AYT') };
  const row = buildTimeline([hotel, web]).days[0].rows[0];
  assert.equal(row.time, '08:45');
  assert.equal(row.subtitle, 'PC2036 · 1 sa 20 dk');
});

test('empty cart: no days, empty summary; date ranges', () => {
  const t = buildTimeline([]);
  assert.deepEqual(t.days, []);
  assert.equal(t.dateRange, null);
  assert.equal(summaryLine(t), '');
  assert.equal(dateRangeText('2026-12-30', '2027-01-02'), '30 Aralık 2026 - 2 Ocak 2027');
  assert.equal(dateRangeText('2026-11-29', '2026-12-02'), '29 Kasım - 2 Aralık');
});
