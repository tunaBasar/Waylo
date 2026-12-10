import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

// Same cases as mobile/__tests__/hotel-detail-photo-led.test.ts (PHOTO-LED-DESIGN-CONTRACT 6.3).
async function mod() {
  const source = await readFile(new URL('../src/lib/hotel-detail.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

const offer = (o) => ({
  roomTypeId: 'rt', roomTypeName: 'Oda', ratePlanId: 'rp', ratePlanName: 'Standart', mealPlan: 'BREAKFAST',
  cancellationPolicy: 'FREE_CANCELLATION', freeCancellationDaysBefore: 2, nights: 2, currency: 'TRY', totalAmount: 6300, ...o,
});
const now = new Date(2026, 11, 10, 12, 0);

test('ratingChip is null without reviews', async () => {
  const { ratingChip } = await mod();
  assert.equal(ratingChip(4.6, 0), null);
  assert.equal(ratingChip(null, 10), null);
  assert.equal(ratingChip(undefined, undefined), null);
});

test('ratingChip formats score, word and count', async () => {
  const { ratingChip } = await mod();
  assert.deepEqual(ratingChip(4.56, 642), { score: '4,6', word: 'Harika', count: '642 yorum', label: 'Puan 5 üzerinden 4,6, Harika, 642 yorum' });
});

test('ratingChip has no praise word for a weak score', async () => {
  const { ratingChip, ratingWord } = await mod();
  assert.equal(ratingWord(3.2), null);
  assert.equal(ratingChip(3.2, 3)?.label, 'Puan 5 üzerinden 3,2, 3 yorum');
  assert.equal(ratingWord(4), 'Çok iyi');
  assert.equal(ratingWord(3.5), 'İyi');
});

test('untilText uses the Turkish dative', async () => {
  const { untilText } = await mod();
  assert.equal(untilText('2026-12-18'), "18 Aralık'a kadar");
  assert.equal(untilText('2027-09-03'), "3 Eylül'e kadar");
  assert.equal(untilText('2027-10-01'), "1 Ekim'e kadar");
});

test('freeCancelLastDay is the day before checkIn - N days', async () => {
  const { freeCancelLastDay } = await mod();
  assert.equal(freeCancelLastDay(offer({ freeCancellationDaysBefore: 2 }), '2026-12-20', now), '2026-12-17');
});

test('freeCancelLastDay is null for non-refundable, missing rule or a passed deadline', async () => {
  const { freeCancelLastDay } = await mod();
  assert.equal(freeCancelLastDay(offer({ cancellationPolicy: 'NON_REFUNDABLE' }), '2026-12-20', now), null);
  assert.equal(freeCancelLastDay(offer({ freeCancellationDaysBefore: null }), '2026-12-20', now), null);
  assert.equal(freeCancelLastDay(offer({}), undefined, now), null);
  assert.equal(freeCancelLastDay(offer({ freeCancellationDaysBefore: 2 }), '2026-12-12', now), null);
});

test('factTiles shows meal plan of the cheapest rate and free cancellation date', async () => {
  const { factTiles } = await mod();
  const t = factTiles([offer({ totalAmount: 9000, mealPlan: 'HALF_BOARD' }), offer({ totalAmount: 6300, mealPlan: 'BREAKFAST' })], '2026-12-20', null, now);
  assert.deepEqual(t.map((x) => x.key), ['meal', 'cancel']);
  assert.equal(t[0].title, 'Oda kahvaltı');
  assert.equal(t[1].title, 'Ücretsiz iptal');
  assert.equal(t[1].detail, "17 Aralık'a kadar");
});

test('factTiles says only "seçeneği" when just a dearer rate is free to cancel', async () => {
  const { factTiles } = await mod();
  const t = factTiles([offer({ totalAmount: 9000 }), offer({ totalAmount: 6300, cancellationPolicy: 'NON_REFUNDABLE' })], '2026-12-20', null, now);
  assert.deepEqual(t[1], { key: 'cancel', icon: 'shield-check-outline', title: 'Ücretsiz iptal seçeneği' });
});

test('factTiles leaves unknown facts out', async () => {
  const { factTiles } = await mod();
  assert.deepEqual(factTiles([], '2026-12-20', null, now), []);
  assert.deepEqual(factTiles([offer({ cancellationPolicy: 'NON_REFUNDABLE' })], '2026-12-20', undefined, now).map((x) => x.key), ['meal']);
});

test('factTiles adds the sea distance only when known', async () => {
  const { factTiles } = await mod();
  const t = factTiles([offer({})], '2026-12-20', 200, now)[2];
  assert.equal(t.key, 'sea');
  assert.equal(t.title, 'Denize 200 m');
  assert.equal(factTiles([], null, 1500, now)[0].title, 'Denize 1,5 km');
});

test('cheapestNightly is the lowest rounded nightly price', async () => {
  const { cheapestNightly } = await mod();
  assert.deepEqual(cheapestNightly([offer({ totalAmount: 7000, nights: 2 }), offer({ totalAmount: 3150, nights: 1 })]), { amount: 3150, currency: 'TRY' });
  assert.equal(cheapestNightly([]), null);
  assert.equal(cheapestNightly([offer({ nights: 0 })]), null);
});

test('photoStrip skips the hero, shows three and counts the rest', async () => {
  const { photoStrip } = await mod();
  assert.deepEqual(photoStrip([1, 2, 3, 4, 5, 6]), { shown: [2, 3, 4], more: 2 });
  assert.deepEqual(photoStrip([1, 2]), { shown: [2], more: 0 });
  assert.deepEqual(photoStrip([1]), { shown: [], more: 0 });
});

test('photoStrip with four tiles feeds the desktop mosaic', async () => {
  const { photoStrip } = await mod();
  assert.deepEqual(photoStrip([1, 2, 3, 4, 5, 6, 7], 4), { shown: [2, 3, 4, 5], more: 2 });
});
