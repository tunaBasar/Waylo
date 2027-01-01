import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { loadLib } from './_i18n.mjs';

// i2-aile-3 (01.01.2027): one way to count people, babies (under 2) apart from children, web and app.
const p = await loadLib('party-text.ts');
const summary = await loadLib('order-summary.ts');
const doc = await loadLib('booking-document.ts');

test('Gamze: 2 adults, children of 7 and 1 read the same everywhere', () => {
  assert.equal(p.partyText(2, [7, 1]), '2 yetişkin, 1 çocuk (7 yaş), 1 bebek');
  assert.equal(p.partyText(2, 1, 1), '2 yetişkin, 1 çocuk, 1 bebek');
  assert.equal(p.partyText(2, [0, 1]), '2 yetişkin, 2 bebek');
  assert.equal(p.partyText(1, []), '1 yetişkin');
  const order = summary.summaryItemLines({ vertical: 'HOTEL', roomGuests: [{ adults: 2, childrenAges: [7, 1] }] }, {}, (s, v) => s.replace(/\{(\w+)\}/g, (_, k) => v[k]), {});
  assert.ok(order.includes('1. oda: 2 yetişkin, 1 çocuk (7 yaş), 1 bebek'));
  assert.equal(doc.docRoomsText([{ adults: 2, childrenAges: [7, 1] }, { adults: 1 }]), '1. oda: 2 yetişkin, 1 çocuk (7 yaş), 1 bebek, 2. oda: 1 yetişkin');
});

test('the app keeps the same helper', async () => {
  assert.equal(await readFile(new URL('../src/lib/party-text.ts', import.meta.url), 'utf8'),
    await readFile(new URL('../../mobile/src/features/partyText.ts', import.meta.url), 'utf8'));
});

test('hotel form: children and babies asked apart, one ages list sent', () => {
  assert.deepEqual(p.resizeParty([7, 1], 1, 1), [7, 1]);
  assert.deepEqual(p.resizeParty([7, 1], 2, 1), [7, 5, 1]);
  assert.deepEqual(p.resizeParty([7, 1], 1, 0), [7]);
  assert.deepEqual(p.resizeParty([], 0, 2), [1, 1]);
  assert.deepEqual(p.resizeParty([1, 7], 1, 1), [7, 1]);
});

test('kids only', () => {
  assert.equal(p.kidsText([7, 1]), '1 çocuk (7 yaş), 1 bebek');
  assert.equal(p.kidsText([]), '');
});
