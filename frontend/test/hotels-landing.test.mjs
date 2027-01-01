import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const src = await readFile(new URL('../src/lib/hotels-landing.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const m = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);

const money = n => new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY' }).format(n);

test('landing discover query has no city', () => {
  const q = new URLSearchParams(m.landingDiscoverQuery());
  assert.equal(q.has('city'), false);
  assert.equal(q.get('adults'), '2');
  assert.equal(q.get('days'), '30');
  assert.equal(q.get('size'), '50');
  assert.equal(q.get('sort'), 'price');
});

test('the undated list asks for the party of the form and says what the number means', () => {
  const q = new URLSearchParams(m.landingDiscoverQuery(1, [5]));
  assert.equal(q.get('adults'), '1');
  assert.deepEqual(q.getAll('childrenAges'), ['5']);
  assert.equal(m.landingNightlyMeaning(1, 0), '1 kişi, 1 gece · önümüzdeki 30 günün en düşüğü');
  assert.equal(m.landingNightlyMeaning(2, 1), '3 kişi, 1 gece · önümüzdeki 30 günün en düşüğü');
});

test('from price line', () => {
  assert.equal(m.landingFromText({ amount: 1250, currency: 'TRY' }), `Gecelik ${money(1250)}'den başlayan`);
  assert.equal(m.landingFromText(null), null);
});

test('isoDateTr converts ISO dates to dd.MM.yyyy by string split', () => {
  assert.equal(m.isoDateTr('2026-12-10'), '10.12.2026');
  assert.equal(m.isoDateTr('2027-01-02'), '02.01.2027');
  assert.equal(m.isoDateTr('not-a-date'), 'not-a-date');
});

test('card score text uses one decimal with comma and review count', () => {
  assert.equal(m.cardScoreText(4, 1), '4,0 / 5 (1 değerlendirme)');
  assert.equal(m.cardScoreText(4.25, 12), '4,3 / 5 (12 değerlendirme)');
  assert.equal(m.cardScoreText(4.5, 0), null);
  assert.equal(m.cardScoreText(null, 3), null);
  assert.equal(m.cardScoreText(undefined, undefined), null);
});

test('stay price line and badges', () => {
  const o = { totalAmount: 5200, currency: 'TRY', nights: 2, mealPlan: 'BREAKFAST', cancellationPolicy: 'NON_REFUNDABLE' };
  assert.equal(m.stayPriceText(o), `2 gece, toplam ${money(5200)}`);
  const b = m.offerBadgeTexts(o, '2026-12-01', { BREAKFAST: 'Kahvaltı dahil' }, (p) => (p === 'NON_REFUNDABLE' ? 'İade edilmez' : 'x'));
  assert.deepEqual(b, { meal: 'Kahvaltı dahil', policy: 'İade edilmez' });
});