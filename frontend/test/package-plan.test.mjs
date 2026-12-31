import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const toUrl = code => `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`;
const transpile = src => ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;

const m = await import(toUrl(transpile(await readFile(new URL('../src/lib/package-plan.ts', import.meta.url), 'utf8'))));
const shared = await import(toUrl(transpile(await readFile(new URL('../src/lib/curated-packages.ts', import.meta.url), 'utf8'))));

const apiStub = 'const api = { get: async () => ({}), getWithTotal: async () => ({}) };\n';
const placesSrc = await readFile(new URL('../src/lib/places.ts', import.meta.url), 'utf8');
const placesUrl = toUrl(transpile(apiStub + placesSrc.replace(/import \{[^}]+\} from '\.\/api';\n?/, '')));
const planSrc = await readFile(new URL('../src/lib/plan.ts', import.meta.url), 'utf8');
const shortDateUrl = `data:text/javascript;base64,${Buffer.from(ts.transpileModule(await readFile(new URL('../src/lib/short-date.ts', import.meta.url), 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText).toString('base64')}`;
const roomsUrl = toUrl(transpile(await readFile(new URL('../src/lib/rooms.ts', import.meta.url), 'utf8')));
const plan = await import(toUrl(transpile(apiStub + planSrc.replace(/import \{[^}]+\} from '\.\/api';\n?/, '').replace("from './places'", `from '${placesUrl}'`).replaceAll("from './rooms'", `from '${roomsUrl}'`).replace("from './short-date'", `from '${shortDateUrl}'`))));

const pkg = (over = {}) => ({
  id: 'p1', ownerType: 'PARTNER', creatorName: 'Deniz Otel', title: 'Bodrum kaçamağı', summary: 'Kısa bir kaçamak.', description: null,
  city: 'Bodrum', nights: 3, startFrom: null, startTo: null,
  hotel: { id: 'h1', name: 'Deniz Otel', stars: 4, coverMediaId: 'm1', coverCredit: 'Fotoğraf: X', roomTypeId: 'r2', roomTypeName: 'Deniz manzaralı' },
  transport: { mode: 'FLIGHT', originCity: 'Ankara' },
  car: { branchId: 'b1', branchName: 'Bodrum Havalimanı', category: 'SUV' },
  publishedAt: '2026-12-14T10:00:00Z',
  ...over,
});

test('planFromPackage fills city, adults, hotel, stay, transport and the preset', () => {
  const p = m.planFromPackage(pkg(), '2026-12-28', 2);
  assert.deepEqual(p, {
    city: 'Bodrum', adults: 2, from: '2026-12-28', hotel: { id: 'h1', name: 'Deniz Otel', city: 'Bodrum' },
    checkIn: '2026-12-28', checkOut: '2026-12-31', transport: 'FLIGHT',
    curatedPackage: { id: 'p1', title: 'Bodrum kaçamağı', roomTypeId: 'r2', carBranchId: 'b1', carCategory: 'SUV', transportMode: 'FLIGHT', originCity: 'Ankara' },
  });
  assert.deepEqual(p.curatedPackage, shared.presetFrom(pkg()));
});

test('planFromPackage leaves transport out for NONE and crosses month ends', () => {
  const p = m.planFromPackage(pkg({ transport: { mode: 'NONE', originCity: null }, car: null, nights: 2 }), '2026-12-31', 1);
  assert.equal(p.transport, undefined);
  assert.equal(p.checkOut, '2027-01-02');
  assert.equal(p.curatedPackage.carBranchId, null);
});

test('the plan keeps the preset through sessionStorage parsing', () => {
  const stored = plan.parsePlan(JSON.stringify(m.planFromPackage(pkg(), '2026-12-28', 3)));
  assert.equal(stored.curatedPackage.id, 'p1');
  assert.equal(stored.curatedPackage.transportMode, 'FLIGHT');
  assert.equal(plan.parsePlan(JSON.stringify({ city: 'Bodrum', adults: 2, curatedPackage: { id: 'x' } })).curatedPackage, undefined);
  assert.equal(plan.parsePreset({ id: 'a', title: 'b', transportMode: 'NONE', originCity: 'Ankara' }).originCity, null);
  assert.equal(plan.parsePreset({ id: 'a', title: 'b', transportMode: 'TRAIN' }), null);
});

test('step order skips transport for NONE and car without a car', () => {
  const base = shared.presetFrom(pkg());
  assert.equal(m.stepAfterHotel(null), '/plan/transport');
  assert.equal(m.stepAfterHotel(base), '/plan/transport');
  assert.equal(m.stepAfterHotel({ ...base, transportMode: 'NONE' }), '/plan/car');
  assert.equal(m.stepAfterHotel({ ...base, transportMode: 'NONE', carBranchId: null }), '/plan/trip');
  assert.equal(m.stepAfterTransport(null), '/plan/car');
  assert.equal(m.stepAfterTransport(base), '/plan/car');
  assert.equal(m.stepAfterTransport({ ...base, carBranchId: null }), '/plan/trip');
  assert.equal(m.packagePlanPath(pkg()), '/plan/hotel/h1');
});

test('packageRoomFirst puts the package room type first', () => {
  const groups = [{ roomTypeId: 'r1' }, { roomTypeId: 'r2' }, { roomTypeId: 'r3' }];
  assert.deepEqual(m.packageRoomFirst(groups, shared.presetFrom(pkg())).map(g => g.roomTypeId), ['r2', 'r1', 'r3']);
  assert.equal(m.packageRoomFirst(groups, null), groups);
});

test('stay availability and the starting price from the hotel calendar', () => {
  const day = (date, available, amount) => ({ date, available, price: amount == null ? null : { amount, currency: 'TRY' } });
  const days = [day('2026-12-28', true, 1000), day('2026-12-29', true, 1500), day('2026-12-30', true, 2000), day('2026-12-31', false, null)];
  assert.equal(m.startAvailable(days, '2026-12-28', 3), true);
  assert.equal(m.startAvailable(days, '2026-12-29', 3), false);
  assert.equal(m.startAvailable(days, '2026-12-30', 5), false);
  assert.equal(m.startAvailable(days, '2027-02-01', 2), null);
  assert.deepEqual(m.stayTotal(days, '2026-12-28', 3), { total: 4500, currency: 'TRY' });
  assert.equal(m.stayTotal(days, '2026-12-29', 3), null);
  assert.equal(m.stayFromText(12500, 'TRY'), "Konaklama 12.500 TL'den başlıyor");
});

test('cart tag: parsing, empty cart, unavailable error and checkout field', () => {
  assert.deepEqual(m.parseTag('{"id":"p1","title":"Bodrum kaçamağı","x":1}'), { id: 'p1', title: 'Bodrum kaçamağı' });
  assert.equal(m.parseTag('{"id":"p1"}'), null);
  assert.equal(m.parseTag('nope'), null);
  assert.equal(m.parseTag(null), null);
  assert.equal(m.tagKey('u1'), 'waylo_cart_package.u1');
  assert.equal(m.tagKey(null), null);
  const tag = shared.tagFrom(pkg());
  assert.equal(m.activeTag(tag, 0), null);
  assert.equal(m.activeTag(tag, 2), tag);
  assert.equal(m.isPackageUnavailable(422, 'PACKAGE_UNAVAILABLE'), true);
  assert.equal(m.isPackageUnavailable(422, 'QUOTE_EXPIRED'), false);
  assert.equal(m.isPackageUnavailable(409, 'PACKAGE_UNAVAILABLE'), false);
  assert.deepEqual(shared.checkoutPackageField(m.activeTag(tag, 1)), { curatedPackageId: 'p1' });
  assert.deepEqual(shared.checkoutPackageField(m.activeTag(tag, 0)), {});
});
