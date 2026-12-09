import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/car-filters.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const f = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

const o = (id, companyName, branchName, totalAmount, depositAmount, transmission, fuelType, category) =>
  ({ id, companyName, branchName, totalAmount, depositAmount, transmission, fuelType, category });
const ids = list => list.map(x => x.id);

const city = [
  o('a', 'Pusula Araç Kiralama', 'İstanbul Havalimanı (IST)', 3000, 5000, 'MANUAL', 'PETROL', 'ECONOMY'),
  o('b', 'Çınar Oto', 'Kadıköy', 3000, 4000, 'AUTOMATIC', 'DIESEL', 'COMPACT'),
  o('c', 'Anadolu Rent', 'Beşiktaş', 4500, 4000, 'AUTOMATIC', 'HYBRID', 'SUV'),
  o('d', 'Pusula Araç Kiralama', 'Beşiktaş', 3000, 5000, 'MANUAL', 'PETROL', 'ECONOMY'),
];
const LABELS = { AUTOMATIC: 'Otomatik', MANUAL: 'Manuel', PETROL: 'Benzin', DIESEL: 'Dizel', HYBRID: 'Hibrit',
  ECONOMY: 'Ekonomi', COMPACT: 'Kompakt', SUV: 'SUV' };

test('price sort: total, ties by company (Turkish order) then branch', () => {
  assert.deepEqual(ids(f.sortCars(city, 'price')), ['b', 'd', 'a', 'c']);
});

test('deposit sort: deposit, ties by total then company', () => {
  assert.deepEqual(ids(f.sortCars(city, 'deposit')), ['b', 'c', 'd', 'a']);
});

test('filters combine, empty list means all', () => {
  assert.deepEqual(ids(f.applyCarFilters(city, f.DEFAULT_CAR_FILTERS)), ['b', 'd', 'a', 'c']);
  const only = { ...f.DEFAULT_CAR_FILTERS, transmissions: ['AUTOMATIC'], fuels: ['HYBRID'] };
  assert.deepEqual(ids(f.applyCarFilters(city, only)), ['c']);
  assert.deepEqual(ids(f.applyCarFilters(city, { ...f.DEFAULT_CAR_FILTERS, companies: ['Pusula Araç Kiralama'] })), ['d', 'a']);
});

test('company counts in Turkish order', () => {
  assert.deepEqual(f.carCompanyCounts(city), [
    { name: 'Anadolu Rent', count: 1 }, { name: 'Çınar Oto', count: 1 }, { name: 'Pusula Araç Kiralama', count: 2 },
  ]);
});

test('options list only present values in the fixed order, with labels and counts', () => {
  assert.deepEqual(f.carOptions(city, 'fuelType', f.FUEL_ORDER, LABELS).map(f.optionLabel), ['Benzin (2)', 'Dizel (1)', 'Hibrit (1)']);
  assert.deepEqual(f.carOptions(city, 'transmission', f.TRANSMISSION_ORDER, LABELS).map(f.optionLabel), ['Otomatik (2)', 'Manuel (2)']);
  assert.deepEqual(f.carOptions(city, 'category', f.CATEGORY_ORDER, LABELS).map(x => x.key), ['ECONOMY', 'COMPACT', 'SUV']);
});

test('texts', () => {
  assert.equal(f.carSummaryText(16, 5), '16 araçtan 5 tanesi gösteriliyor');
  assert.equal(f.carSummaryText(16, 0), 'Bu filtrelerle sonuç yok.');
  assert.equal(f.cityEmptyText('İzmir'), 'Bu tarihlerde İzmir için müsait araç yok. Bir şube seçerseniz nedenlerini görürsünüz.');
  assert.equal(f.companyBranchLine(city[0]), 'Pusula Araç Kiralama · İstanbul Havalimanı (IST)');
});

test('URL round trip keeps other keys, defaults leave no keys, old links mean defaults', () => {
  const full = { sort: 'deposit', companies: ['Çınar Oto'], transmissions: ['MANUAL'], fuels: ['DIESEL', 'PETROL'], categories: ['SUV'] };
  const q = f.encodeCarFilters(new URLSearchParams('city=İstanbul'), full);
  assert.equal(q.get('city'), 'İstanbul');
  assert.deepEqual(q.getAll('fuel'), ['PETROL', 'DIESEL']);
  assert.deepEqual(f.decodeCarFilters(new URLSearchParams(q.toString())), { ...full, fuels: ['PETROL', 'DIESEL'] });
  assert.equal(f.encodeCarFilters(new URLSearchParams('city=x&sort=deposit&fuel=LPG'), f.DEFAULT_CAR_FILTERS).toString(), 'city=x');
  assert.deepEqual(f.decodeCarFilters(new URLSearchParams('city=x&sort=early&fuel=COAL')), f.DEFAULT_CAR_FILTERS);
  assert.ok(f.isDefaultCar(f.decodeCarFilters(new URLSearchParams(''))));
});
