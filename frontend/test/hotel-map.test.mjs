import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

// HOTEL-MAP-CONTRACT 6; same cases as mobile/__tests__/hotel-map.test.ts.
async function mod() {
  const source = await readFile(new URL('../src/lib/hotel-map.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}
const norm = (s) => (s ?? '').replace(/\u00a0/g, ' ');

test('isPinnable needs finite numbers in range, not both 0', async () => {
  const { isPinnable } = await mod();
  assert.equal(isPinnable({ latitude: 36.88, longitude: 30.7 }), true);
  assert.equal(isPinnable({ latitude: 0, longitude: 30 }), true);
  assert.equal(isPinnable({ latitude: 0, longitude: 0 }), false);
  assert.equal(isPinnable({ latitude: null, longitude: 30 }), false);
  assert.equal(isPinnable({ latitude: 36 }), false);
  assert.equal(isPinnable({ latitude: Number.NaN, longitude: 30 }), false);
  assert.equal(isPinnable({ latitude: 91, longitude: 30 }), false);
  assert.equal(isPinnable({ latitude: 36, longitude: -181 }), false);
  assert.equal(isPinnable({ latitude: -90, longitude: 180 }), true);
  assert.equal(isPinnable(null), false);
});

test('pinPoint and pinnable keep only pinnable hotels', async () => {
  const { pinPoint, pinnable } = await mod();
  assert.deepEqual(pinPoint({ latitude: 1, longitude: 2 }), { latitude: 1, longitude: 2 });
  assert.equal(pinPoint({ latitude: 0, longitude: 0 }), null);
  const list = [{ id: 'a', latitude: 1, longitude: 2 }, { id: 'b', latitude: null, longitude: null }, { id: 'c', latitude: 3, longitude: 4 }];
  assert.deepEqual(pinnable(list).map((h) => h.id), ['a', 'c']);
});

test('pinBounds boxes all points', async () => {
  const { pinBounds, boundsRegion, zoomRegion } = await mod();
  assert.equal(pinBounds([]), null);
  assert.deepEqual(pinBounds([{ latitude: 36, longitude: 30 }, { latitude: 37, longitude: 29 }, { latitude: 36.5, longitude: 31 }]),
    { minLat: 36, maxLat: 37, minLon: 29, maxLon: 31 });
  const one = boundsRegion({ minLat: 36, maxLat: 36, minLon: 30, maxLon: 30 });
  assert.equal(one.latitude, 36);
  assert.ok(Math.abs(one.latitudeDelta - 360 / 2 ** 15) < 1e-9);
  assert.ok(Math.abs(zoomRegion({ latitude: 1, longitude: 2 }).longitudeDelta - 360 / 2 ** 15) < 1e-9);
});

test('pin text and label use the nightly price in whole liras', async () => {
  const { nightlyOf, pinText, pinLabel, nightlyLine } = await mod();
  const n = nightlyOf({ totalAmount: 6301, nights: 2, currency: 'TRY' });
  assert.deepEqual(n, { amount: 3151, currency: 'TRY' });
  assert.equal(nightlyOf({ totalAmount: 100, nights: 0, currency: 'TRY' }), null);
  assert.equal(nightlyOf(null), null);
  assert.equal(norm(pinText(n)), '₺3.151');
  assert.equal(pinText(null), null);
  assert.equal(norm(pinLabel('Deniz Otel', n)), 'Deniz Otel, gecelik ₺3.151');
  assert.equal(pinLabel('Deniz Otel', null), 'Deniz Otel');
  assert.equal(norm(nightlyLine({ amount: 1550, currency: 'TRY' })), "Gecelik ₺1.550'den");
});

test('mapsLink per platform', async () => {
  const { mapsLink, googleMapsLink } = await mod();
  const p = { latitude: 36.88, longitude: 30.7 };
  assert.equal(mapsLink('ios', p, 'Deniz Otel'), 'https://maps.apple.com/?ll=36.88,30.7&q=Deniz%20Otel');
  assert.equal(mapsLink('android', p, 'Deniz Otel'), 'geo:36.88,30.7?q=36.88,30.7(Deniz%20Otel)');
  assert.equal(mapsLink('web', p, 'Deniz Otel'), 'https://www.google.com/maps/search/?api=1&query=36.88,30.7');
  assert.equal(googleMapsLink(p), 'https://www.google.com/maps/search/?api=1&query=36.88,30.7');
});

test('missingLine counts results without coordinates', async () => {
  const { missingLine } = await mod();
  assert.equal(missingLine(5, 3), '2 otelin konumu henüz eklenmedi; bu oteller listede.');
  assert.equal(missingLine(3, 3), null);
});

test('previewLabel names the address and city', async () => {
  const { previewLabel } = await mod();
  assert.equal(previewLabel('Lara Cd. 5', 'Antalya'), 'Otelin konumu: Lara Cd. 5, Antalya. Haritada açın');
  assert.equal(previewLabel('', 'Antalya'), 'Otelin konumu: Antalya. Haritada açın');
});
