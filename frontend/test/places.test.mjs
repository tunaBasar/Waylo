import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/places.ts', import.meta.url), 'utf8');
const stripped = 'const api = { get: async (url) => globalThis.__apiGet(url) };\n' + source.replace(/import \{[^}]+\} from '\.\/api';\n?/, '');
const { outputText } = ts.transpileModule(stripped, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const m = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

test('foldPlace folds Turkish letters like backend PlaceNames', () => {
  assert.equal(m.foldPlace('  İSTANBUL '), 'istanbul');
  assert.equal(m.foldPlace('Şanlıurfa'), 'sanliurfa');
  assert.equal(m.foldPlace('Eskişehir Çağrı Üç Öğün'), 'eskisehir cagri uc ogun');
  assert.equal(m.foldPlace('IĞDIR'), 'igdir');
  assert.equal(m.foldPlace('Café'), 'cafe');
  assert.equal(m.foldPlace(null), '');
});

test('pickExact matches label or value after folding, else null', () => {
  const opts = [m.airportOption({ iataCode: 'ESB', name: 'Ankara Esenboğa' }), m.cityOption('İzmir')];
  assert.equal(m.pickExact('ankara esenboga (esb)', opts).value, 'ESB');
  assert.equal(m.pickExact('esb', opts).value, 'ESB');
  assert.equal(m.pickExact('izmir', opts).value, 'İzmir');
  assert.equal(m.pickExact('ank', opts), null);
  assert.equal(m.pickExact('  ', opts), null);
});

test('airportOption label shows name and IATA with Turkish characters', () => {
  assert.equal(m.airportOption({ iataCode: 'ESB', name: 'Ankara Esenboğa' }).label, 'Ankara Esenboğa (ESB)');
});

test('distinctPlaces keeps first spelling per folded value', () => {
  const out = m.distinctPlaces([m.cityOption('İzmir'), m.cityOption('Izmir'), m.cityOption('Ankara')]);
  assert.deepEqual(out.map(o => o.value), ['İzmir', 'Ankara']);
});

test('fetchers build the contract URLs and bus cities are distinct', async () => {
  const urls = [];
  globalThis.__apiGet = async url => {
    urls.push(url);
    if (url.startsWith('/api/bus-terminals')) return { data: [{ city: 'Ankara', name: 'AŞTİ' }, { city: 'ANKARA', name: 'Dikmen' }, { city: 'Bolu', name: 'Bolu' }] };
    if (url.startsWith('/api/airports')) return { data: [{ iataCode: 'ESB', name: 'Ankara Esenboğa' }] };
    return { data: [{ city: 'Ankara', country: 'Türkiye', hotelCount: 3 }] };
  };
  assert.deepEqual((await m.fetchBusCityOptions('an')).map(o => o.value), ['Ankara', 'Bolu']);
  assert.equal((await m.fetchAirportOptions('ank'))[0].label, 'Ankara Esenboğa (ESB)');
  assert.equal((await m.fetchCityOptions('an'))[0].value, 'Ankara');
  assert.ok(urls.includes('/api/bus-terminals?q=an&limit=50'));
  assert.ok(urls.includes('/api/airports/search?q=ank&limit=10'));
  assert.ok(urls.includes('/api/hotels/cities?q=an&limit=10'));
});

test('resolvePlace: selected wins, exact folded fetch counts, otherwise null', async () => {
  const sel = m.cityOption('Ankara');
  const never = async () => { throw new Error('should not fetch'); };
  assert.equal(await m.resolvePlace('Ankara', sel, never), sel);
  const fetcher = async () => [m.cityOption('Ankara'), m.cityOption('Antalya')];
  assert.equal((await m.resolvePlace('antalya', null, fetcher)).value, 'Antalya');
  assert.equal(await m.resolvePlace('An', null, fetcher), null);
  assert.equal(await m.resolvePlace('', null, fetcher), null);
  assert.equal(await m.resolvePlace('x', null, never), null);
});
