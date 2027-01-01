// hog 01.01: a customer in New York, Köln or London reads the same day and hour as one in Istanbul. Node re-reads the
// zone when process.env.TZ changes, so the helpers below run as on a device far from Türkiye.
process.env.TZ = 'America/New_York';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function loadSrc(source) {
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}
const read = (f) => readFile(new URL(`../src/lib/${f}`, import.meta.url), 'utf8');

test('foreign zone: the device really is in New York', () => {
  assert.equal(new Date('2027-01-20T21:30:00Z').getHours(), 16);
});

test('foreign zone: a bus at 21.30 on 20 January stays 20 January (date-change label)', async () => {
  const help = await read('company-cancel-help.ts');
  const flow = (await read('date-change-flow.ts')).replace(/import \{[^}]*\} from '@\/lib\/company-cancel-help';\n/, help);
  const m = await loadSrc(flow);
  assert.equal(m.dateChangeLabel({ id: 'b', vertical: 'BUS', description: 'Ankara - İzmir, 20.01.2027 21:30', pickupAt: '2027-01-20T21:30:00', returnAt: '2027-01-21T06:30:00' }), 'Ankara - İzmir, 20-21 Ocak');
});

test('foreign zone: support reply time and holidays follow Istanbul', async () => {
  const h = await loadSrc(await read('support-hours.ts'));
  assert.equal(h.isWorkingNow(new Date('2027-01-04T10:00:00+03:00')), true);
  assert.equal(h.isWorkingNow(new Date('2027-01-01T11:00:00+03:00')), false);
});

test('foreign zone: flight times are the airport time the offer writes', async () => {
  const a = await loadSrc((await read('a11y-names.ts')).replace(/^import .*$/gm, ''));
  assert.match(a.selectFlightName('PC1', '2027-01-20T08:10:00+01:00', '2027-01-20T12:25:00+03:00', 100, 'TRY'), /08:10 - 12:25/);
});

test('i6-2 Berlin proof: pay-by and car times read in Istanbul time, a zone-less return stays 10:00', async () => {
  const src = (await read('car.ts'));
  const m = src.match(/export function formatDateTime[\s\S]*?\n}\n/);
  const f = await loadSrc(m[0]);
  assert.equal(f.formatDateTime('2027-01-01T06:46:00Z'), '01.01.2027 09:46');
  assert.equal(f.formatDateTime('2027-02-15T10:00:00'), '15.02.2027 10:00');
  assert.equal(f.formatDateTime('2027-02-15T07:00:00Z'), '15.02.2027 10:00');
});

test('i6-2: the car is picked up on the arrival day, an hour after the arrival', async () => {
  const t = await loadSrc(await read('trip-context.ts'));
  const items = [{ vertical: 'BUS', when: { departAt: '2027-01-31T22:00', arriveAt: '2027-02-01T09:00', from: 'İstanbul', to: 'Antalya' } }];
  assert.deepEqual(t.arrivalPickup(items, 'Antalya'), { date: '2027-02-01', time: '10:00' });
  assert.deepEqual(t.arrivalPickup([{ vertical: 'FLIGHT', when: { arriveAt: '2027-02-01T23:30', to: 'Antalya' } }], null), { date: '2027-02-02', time: '01:00' });
  assert.equal(t.arrivalPickup(items, 'İzmir'), null);
});

test('i6-2 calendar: bus in the place time with its zone, flight in UTC, hotel as days; no price', async () => {
  const c = await loadSrc(await read('calendar-ics.ts'));
  const bus = c.calendarIcs({ id: 'b1', title: 'İstanbul - Antalya', start: '2027-01-31T22:00:00', end: '2027-02-01T09:00:00', orderCode: 'AB12CD34' }, '2027-01-01T06:00:00Z');
  assert.match(bus, /DTSTART;TZID=Europe\/Istanbul:20270131T220000/);
  assert.match(bus, /DTEND;TZID=Europe\/Istanbul:20270201T090000/);
  assert.match(bus, /DESCRIPTION:Waylo sipariş AB12CD34/);
  assert.doesNotMatch(bus, /TL|₺|TRY/);
  const flight = c.calendarIcs({ id: 'f1', title: 'PC1', start: '2027-02-01T08:10:00+01:00', orderCode: 'X' }, '2027-01-01T06:00:00Z');
  assert.match(flight, /DTSTART:20270201T071000Z/);
  const hotel = c.calendarIcs({ id: 'h1', title: 'Otel', start: '2027-02-01', end: '2027-02-04', orderCode: 'X' }, '2027-01-01T06:00:00Z');
  assert.match(hotel, /DTSTART;VALUE=DATE:20270201/);
});

test('i6-2 branches: one line per place with the number of companies, all desks in the query', async () => {
  const src = await read('car.ts');
  const part = src.slice(src.indexOf('export function placeQuery')).split('\nexport function getCarOffers')[0]
    + src.slice(src.indexOf('export interface CarPlace'));
  const m = await loadSrc(part);
  const bs = [
    { id: 'a1', organizationId: 'A', name: 'Antalya Havalimanı (AYT)', city: 'Antalya' },
    { id: 'c1', organizationId: 'C', name: ' antalya  havalimanı (AYT) ', city: 'Antalya' },
    { id: 'a2', organizationId: 'A', name: 'Lara', city: 'Antalya' },
  ];
  const places = m.carPlaces(bs, (b) => b.name.trim());
  assert.equal(places.length, 2);
  assert.deepEqual(places[0].ids, ['a1', 'c1']);
  assert.equal(places[0].companies, 2);
  const q = new URLSearchParams(m.placeQuery({ pickupBranchId: 'a1', returnBranchId: 'a1', pickupIds: ['a1', 'c1'], returnIds: ['a1', 'c1'], pickupAt: 'x', returnAt: 'y', driverAge: 30 }));
  assert.deepEqual(q.getAll('pickupBranchId'), ['a1', 'c1']);
  assert.deepEqual(q.getAll('returnBranchId'), ['a1', 'c1']);
  const one = new URLSearchParams(m.placeQuery({ pickupBranchId: 'a2', returnBranchId: 'a2', pickupAt: 'x', returnAt: 'y', driverAge: 30 }));
  assert.deepEqual(one.getAll('pickupBranchId'), ['a2']);
});

test('i2-4: a refused passenger field is named in Turkish and English', async () => {
  const en = JSON.parse(await readFile(new URL('../src/locales/en.json', import.meta.url), 'utf8'));
  const tEn = (s, v) => (en[s] ?? s.split('||')[0]).replace(/\{(\w+)\}/g, (all, k) => (v && k in v ? String(v[k]) : all));
  const src = await read('flight.ts');
  const part = src.slice(src.indexOf('const PAX_TYPE'), src.indexOf('/** Offer codes after which'));
  const m = await loadSrc(`type TFn = (s: string, v?: Record<string, string | number>) => string;\nconst trT: TFn = (s, v) => s.split('||')[0].replace(/\\{(\\w+)\\}/g, (a, k) => (v && k in v ? String(v[k]) : a));\n${part}`);
  const msg = 'Havayolu bu bilgiyi kabul etmedi: Yolcu 3 (bebek): doğum tarihi. Lütfen kontrol edin.';
  assert.equal(m.passengerFieldText(msg), msg);
  assert.equal(m.passengerFieldText(msg, tEn), 'The airline did not accept this: Passenger 3 (infant): date of birth. Please check it.');
  assert.equal(m.passengerFieldText('Yolcu bilgileri havayolu tarafından kabul edilmedi.'), null);
});
