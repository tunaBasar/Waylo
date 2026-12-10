import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function mod() {
  const source = await readFile(new URL('../src/lib/home.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

const card = (value, total, cover = `c/${value}`) => ({ value, title: value, cover, credit: null, price: '₺1', total });

test('pickFeatured takes the most bookable hotels, first on ties, null when none', async () => {
  const { pickFeatured } = await mod();
  assert.equal(pickFeatured([card('A', 2), card('B', 5), card('C', 5)]).value, 'B');
  assert.equal(pickFeatured([card('A', 0), card('B', null)]), null);
  assert.equal(pickFeatured([]), null);
});

test('pickHero avoids the featured photo and falls back to any cover', async () => {
  const { pickHero } = await mod();
  assert.equal(pickHero([card('A', 1), card('B', 1)], 'A').value, 'B');
  assert.equal(pickHero([card('A', 1, null), card('B', 1)], 'B').value, 'B');
  assert.equal(pickHero([card('A', 1, null)], null), null);
});

test('homeGreeting uses the first name, guests get the planning line', async () => {
  const { homeGreeting } = await mod();
  assert.equal(homeGreeting(null), 'Seyahatinizi planlayın');
  assert.equal(homeGreeting({ firstName: ' Ayşe Nur ' }), 'Merhaba, Ayşe');
  assert.equal(homeGreeting({ fullName: 'Can Öz' }), 'Merhaba, Can');
  assert.equal(homeGreeting({ firstName: '' }), 'Merhaba');
});

test('cartBadge hides zero and caps at 99+', async () => {
  const { cartBadge } = await mod();
  assert.equal(cartBadge(0), null);
  assert.equal(cartBadge(-1), null);
  assert.equal(cartBadge(3), '3');
  assert.equal(cartBadge(99), '99');
  assert.equal(cartBadge(100), '99+');
});

test('POPULAR_CITIES matches the app', async () => {
  const { POPULAR_CITIES } = await mod();
  assert.deepEqual(POPULAR_CITIES.map(c => c.value), ['Antalya', 'Muğla', 'İzmir', 'Nevşehir']);
});
