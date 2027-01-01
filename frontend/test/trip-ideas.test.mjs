import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

// TRIP-BUDGET-CONTRACT (D141): the honest lines, the request bounds and the plan a line opens; twin of the app test.
const toUrl = code => `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`;
const transpile = src => ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const m = await import(toUrl(transpile(await readFile(new URL('../src/lib/trip-ideas.ts', import.meta.url), 'utf8'))));

const t = (k, v = {}) => k.replace(/\{(\w+)\}/g, (_, n) => String(v[n]));
const stay = { hotelId: 'h1', hotelName: 'Deniz Otel', stars: 3, nights: 4, total: 4000 };
const bus = { mode: 'BUS', total: 2700, outCompany: 'Metro', outDeparture: '2027-02-08T22:00:00', outArrival: '2027-02-09T06:10:00', backDeparture: '2027-02-12T23:00:00', arrivesLate: true };
const flight = { mode: 'FLIGHT', total: 4838, outCompany: 'THY', outDeparture: '2027-02-08T07:00:00', outArrival: '2027-02-08T08:10:00', backDeparture: '2027-02-12T19:00:00', arrivesLate: false };
const input = { origin: 'Kayseri', checkIn: '2027-02-08', checkOut: '2027-02-12', adults: 1, childAges: [], infantAges: [], budget: 6000 };

test('a sum with "=" only when every part is known, the other way as a second line', () => {
  const l = m.ideaLines({ city: 'Trabzon', stay, bus, flight, known: 'STAY_AND_BUS', sum: 6700, fitsBudget: false, origin: false }, t);
  assert.equal(l.main, 'Trabzon: otel 4 gece 4.000 TL + otobüs gidiş dönüş 2.700 TL = 6.700 TL');
  assert.equal(l.other, 'uçakla 8.838 TL');
  assert.equal(l.late, 'varış 9 Şubat 06.10: ilk gece otelde kalmazsınız.');
});

test('no own transport: "yol hariç" and never an "="; the origin city needs no travel', () => {
  const only = m.ideaLines({ city: 'Uzungöl', stay, bus: null, flight: null, known: 'STAY_ONLY', sum: null, fitsBudget: true, origin: false }, t);
  assert.equal(only.main, 'Uzungöl: otel 4 gece 4.000 TL, yol hariç. Uçuşlara bakın.');
  assert.ok(!only.main.includes('='));
  const home = m.ideaLines({ city: 'Kayseri', stay: { ...stay, total: 3200 }, bus: null, flight: null, known: 'STAY_AT_HOME', sum: 3200, fitsBudget: true, origin: true }, t);
  assert.equal(home.main, 'Kayseri: otel 4 gece 3.200 TL, yol gerekmez.');
});

test('request bounds and query', () => {
  assert.equal(m.tripIdeasError(input, '2027-01-01'), null);
  assert.match(m.tripIdeasError({ ...input, checkOut: '2027-03-12' }, '2027-01-01'), /30 gece/);
  assert.match(m.tripIdeasError({ ...input, checkIn: '2027-12-01', checkOut: '2027-12-03' }, '2027-01-01'), /330/);
  assert.match(m.tripIdeasError({ ...input, origin: ' ' }, '2027-01-01'), /Nereden/);
  assert.equal(m.tripIdeasQuery({ ...input, childAges: [8], infantAges: [1] }),
    'origin=Kayseri&checkIn=2027-02-08&checkOut=2027-02-12&adults=1&childrenAges=8&childrenAges=1&budget=6000');
  assert.deepEqual(m.missingText(['BUS'], t), ['Otobüs fiyatları şu an alınamadı, toplamlar otobüssüz gösteriliyor.']);
});

test('a line opens the plan with hotel, exact dates, party and transport', () => {
  const p = m.planFromIdea({ city: 'Trabzon', stay, bus, flight, known: 'STAY_AND_BUS', sum: 6700, fitsBudget: false, origin: false }, { ...input, childAges: [8] });
  assert.deepEqual(p, { city: 'Trabzon', adults: 1, from: '2027-02-08', hotel: { id: 'h1', name: 'Deniz Otel', city: 'Trabzon' },
    checkIn: '2027-02-08', checkOut: '2027-02-12', transport: 'BUS', origin: { mode: 'BUS', value: 'Kayseri', text: 'Kayseri' }, childAges: [8], budget: 6000 });
  assert.equal(m.tripPlanPath({ stay }), '/plan/hotel/h1');
});
