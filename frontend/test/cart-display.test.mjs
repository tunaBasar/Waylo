import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function load() {
  const source = await readFile(new URL('../src/lib/cart-display.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

test('turkishDates converts ISO dates and times, leaves other text alone', async () => {
  const { turkishDates } = await load();
  assert.equal(turkishDates('2026-12-30 - 2027-01-01'), '30.12.2026 - 01.01.2027');
  assert.equal(turkishDates('2026-12-30T12:00'), '30.12.2026 12:00');
  assert.equal(turkishDates('2026-12-30T12:00:00 - 2027-01-01T10:00:00'), '30.12.2026 12:00 - 01.01.2027 10:00');
  assert.equal(turkishDates('Hilton - Deluxe'), 'Hilton - Deluxe');
  assert.equal(turkishDates(''), '');
});

test('carModelText adds the suffix once', async () => {
  const { carModelText } = await load();
  assert.equal(carModelText('Renault Clio'), 'Renault Clio veya benzeri');
  assert.equal(carModelText('Renault Clio veya benzeri'), 'Renault Clio veya benzeri');
  assert.equal(carModelText('Renault Clio veya benzeri veya benzeri'), 'Renault Clio veya benzeri');
  assert.equal(carModelText('Fiat Egea ve benzeri veya benzeri'), 'Fiat Egea ve benzeri');
  assert.equal(carModelText(' Dacia  Duster '), 'Dacia Duster veya benzeri');
  assert.equal(carModelText(null), '');
});

test('stayLine shows Turkish dates and the night count', async () => {
  const { stayLine } = await load();
  assert.equal(stayLine('2026-12-30', '2027-01-01'), '30.12.2026 - 01.01.2027 · 2 gece');
  assert.equal(stayLine('2026-12-30', '2026-12-30'), '30.12.2026 - 30.12.2026');
});

test('hotel: name as title, room and stay as second line, old ISO labels converted', async () => {
  const { cartItemDisplay } = await load();
  const fresh = cartItemDisplay({ vertical: 'HOTEL', label: 'Hilton Antalya - Deluxe Oda', stay: { checkIn: '2026-12-30', checkOut: '2027-01-01' }, request: {} });
  assert.deepEqual(fresh, { title: 'Hilton Antalya', subtitle: 'Deluxe Oda · 30.12.2026 - 01.01.2027 · 2 gece' });
  const old = cartItemDisplay({ vertical: 'HOTEL', label: 'Hilton Antalya - 2026-12-30 - 2027-01-01', request: {} });
  assert.equal(old.title, 'Hilton Antalya');
  assert.equal(old.subtitle, '30.12.2026 - 01.01.2027 · 2 gece');
  const nameless = cartItemDisplay({ vertical: 'HOTEL', label: '2026-12-30 - 2027-01-01', request: {} });
  assert.deepEqual(nameless, { title: 'Otel', subtitle: '30.12.2026 - 01.01.2027 · 2 gece' });
});

test('car: model title, dates and branch', async () => {
  const { cartItemDisplay } = await load();
  const item = {
    vertical: 'CAR', label: 'Renault Clio veya benzeri, 30.12.2026 12:00 - 01.01.2027 10:00', place: 'Antalya Havalimanı',
    request: { pickupAt: '2026-12-30T12:00:00', returnAt: '2027-01-01T10:00:00' },
  };
  assert.deepEqual(cartItemDisplay(item), { title: 'Renault Clio veya benzeri', subtitle: '30.12.2026 12:00 - 01.01.2027 10:00 · Antalya Havalimanı' });
  const old = cartItemDisplay({ vertical: 'CAR', label: 'Fiat Egea veya benzeri ve benzeri, 2026-12-30T12:00', request: {} });
  assert.equal(old.title, 'Fiat Egea veya benzeri');
  assert.equal(old.subtitle, '30.12.2026 12:00');
});

test('flight and bus titles', async () => {
  const { cartItemDisplay } = await load();
  const flight = cartItemDisplay({ vertical: 'FLIGHT', label: 'TK123 IST -> AYT, 2 yolcu', trip: { flightNumber: 'TK123', departureDate: '2026-12-30', passengers: 2 }, request: {} });
  assert.deepEqual(flight, { title: 'TK123 IST → AYT', subtitle: '30.12.2026 · 2 yolcu' });
  const bus = cartItemDisplay({ vertical: 'BUS', label: 'Ankara - Antalya koltuk 3, 4', place: 'Pusula Turizm', request: {} });
  assert.deepEqual(bus, { title: 'Pusula Turizm · Ankara → Antalya', subtitle: 'Koltuk 3, 4' });
  assert.deepEqual(cartItemDisplay({ vertical: 'BUS', label: 'Ankara - Antalya koltuk 3', request: {} }), { title: 'Ankara → Antalya', subtitle: 'Koltuk 3' });
});

test('old and half-filled items of every kind never throw and fall back to their label', async () => {
  const { cartItemDisplay } = await load();
  const en = (k, v) => (k === 'Ocak' ? 'January' : k).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? String(v[n]) : m));
  const odd = [
    { vertical: 'HOTEL', label: 'Otel A - Oda' }, { vertical: 'HOTEL', label: 'X', stay: {} },
    { vertical: 'CAR', label: 'Fiat Egea' }, { vertical: 'CAR', label: 'Fiat, 2026-12-30T12:00', request: null },
    { vertical: 'FLIGHT', label: 'TK1 IST -> AYT, 2 yolcu' }, { vertical: 'FLIGHT', label: 'TK1', trip: {} }, { vertical: 'FLIGHT', label: 'TK1', trip: { party: {} } },
    { vertical: 'BUS', label: 'A - B koltuk 3' }, { vertical: 'TOUR', label: 'Tur', tour: {} },
    { vertical: 'PARKING', label: 'Bilinmeyen' }, { vertical: 'HOTEL' }, { vertical: 'CAR', label: 5 },
  ];
  for (const item of odd) {
    for (const t of [undefined, en]) {
      const v = cartItemDisplay(item, t);
      assert.equal(typeof v.title, 'string');
      assert.equal(typeof v.subtitle, 'string');
    }
  }
  assert.equal(cartItemDisplay({ vertical: 'PARKING', label: 'Bilinmeyen' }).title, 'Bilinmeyen');
});

test('y5: a bus line says company, from, to, day and hour, then the seats', async () => {
  const { cartItemDisplay } = await load();
  assert.deepEqual(cartItemDisplay({ vertical: 'BUS', label: 'Ankara - Antalya koltuk 13, 14', place: 'Pusula Turizm', request: {},
    when: { departAt: '2027-02-08T21:30', arriveAt: '2027-02-09T06:30', from: 'Ankara', to: 'Antalya' } }),
  { title: 'Pusula Turizm · Ankara → Antalya', subtitle: '08.02.2027 21:30 - 06:30 · Koltuk 13, 14' });
  assert.equal(cartItemDisplay({ vertical: 'BUS', label: ' -  koltuk 13', request: {}, when: { departAt: '2027-02-08T21:30', from: 'Ankara', to: 'Antalya' } }).title, 'Ankara → Antalya');
});

test('a flight line says cities, day and the airports\' own hours, +1 on the next day (hog 01.01)', async () => {
  const { cartItemDisplay } = await load();
  const base = { vertical: 'FLIGHT', label: 'ZZ1421 CGN -> AYT', trip: { flightNumber: 'ZZ1421', departureDate: '2027-02-05', passengers: 1 }, request: {} };
  const cgn = cartItemDisplay({ ...base, when: { departAt: '2027-02-05T03:05', arriveAt: '2027-02-05T08:54', from: 'CGN', to: 'AYT', fromName: 'Köln', toName: 'Antalya' } });
  assert.equal(cgn.subtitle.split(' · ')[0], 'Köln (CGN) - Antalya (AYT), 05.02.2027 03:05 - 08:54');
  const late = cartItemDisplay({ ...base, when: { departAt: '2027-02-05T15:15', arriveAt: '2027-02-06T01:20', from: 'CGN', to: 'AYT' } });
  assert.match(late.subtitle, /^CGN - AYT, 05\.02\.2027 15:15 - 01:20\+1/);
});
