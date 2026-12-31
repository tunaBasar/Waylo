import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const src = await readFile(new URL('../src/lib/car-search.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const m = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);
const TODAY = '2026-12-31';

const full = { city: 'Antalya', pickupBranchId: 'b1', returnBranchId: 'b2', pickupDate: '2027-03-01', pickupTime: '10:30',
  returnDate: '2027-03-05', returnTime: '18:00', driverAge: '30' };

test('a search survives the address (guest signs in and comes back)', () => {
  const q = m.encodeCarSearch(full);
  const back = m.decodeCarSearch(new URLSearchParams(q.toString()), TODAY);
  assert.deepEqual(back, full);
  assert.equal(m.isCompleteCarSearch(back), true);
});

test('invalid or past dates, times and ages are ignored', () => {
  const q = new URLSearchParams({ city: 'Antalya', pickup: '2026-12-30', return: '2027-02-30', pickupTime: '25:00', returnTime: '9:00', age: '12' });
  const s = m.decodeCarSearch(q, TODAY);
  assert.deepEqual(s, { city: 'Antalya' });
  assert.equal(m.isCompleteCarSearch(s), false);
  // a return before the pickup is dropped, junk text too
  const r = m.decodeCarSearch(new URLSearchParams({ city: 'X', pickup: '2027-03-05', return: '2027-03-01' }), TODAY);
  assert.equal(r.returnDate, undefined);
  assert.equal(m.decodeCarSearch(new URLSearchParams({ pickup: 'abc' }), TODAY).pickupDate, undefined);
});

test('the filters in the same query stay readable next to the search', async () => {
  const fsrc = await readFile(new URL('../src/lib/car-filters.ts', import.meta.url), 'utf8');
  const fjs = ts.transpileModule(fsrc, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
  const f = await import(`data:text/javascript;base64,${Buffer.from(fjs).toString('base64')}`);
  const base = m.encodeCarSearch(full);
  const next = f.encodeCarFilters(base, { ...f.DEFAULT_CAR_FILTERS, sort: 'deposit', fuels: ['DIESEL'] });
  assert.equal(next.get('pickup'), '2027-03-01');
  assert.equal(next.get('sort'), 'deposit');
  assert.deepEqual(m.decodeCarSearch(next, TODAY), full);
  assert.equal(f.decodeCarFilters(next).sort, 'deposit');
});

test('way back from the licence section: same-site /vehicles paths only', () => {
  const href = m.licenceHrefFrom('/profile#ehliyet', '/vehicles?city=Antalya&pickup=2027-03-01');
  assert.equal(href, '/profile?from=%2Fvehicles%3Fcity%3DAntalya%26pickup%3D2027-03-01#ehliyet');
  assert.equal(m.carSearchReturnPath('/vehicles?city=Antalya'), '/vehicles?city=Antalya');
  assert.equal(m.carSearchReturnPath('/vehicles'), '/vehicles');
  for (const bad of ['https://evil.test', '//evil.test', '/vehiclesx', '/hotels', '', null, '/vehicles\\x']) assert.equal(m.carSearchReturnPath(bad), null);
});
