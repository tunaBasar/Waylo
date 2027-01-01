// live 01.01: every offer we switched to asked for its own offer request again, so "Yeni fiyatla devam et" came back forever.
// hog 01.01: cheaper or equal goes on with one quiet line, dearer asks once per page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadLib } from './_i18n.mjs';

const own = await loadLib('flight-own.ts');
const web = await readFile(new URL('../src/app/(customer)/flights/offer/page.tsx', import.meta.url), 'utf8');
const app = await readFile(new URL('../../mobile/src/app/flight/[id].tsx', import.meta.url), 'utf8');

/** The page as the flows above: open an offer, ask for an own request once, act on the answer, the customer says yes. */
function openPage(server, first, renders = 12) {
  const owned = new own.OwnOffers();
  let id = first, questions = 0, quiet = 0;
  for (let i = 0; i < renders; i++) {
    if (!owned.ask(id)) continue; // a render of an offer that already is ours asks nothing
    const step = own.againStep(server(id));
    if (step.action === 'switch') { if (step.fellBy) quiet++; owned.mark(step.offerId); id = step.offerId; }
    else if (step.action === 'ask') { questions++; owned.mark(step.answer.offer.offerId); id = step.answer.offer.offerId; }
  }
  return { questions, quiet, id };
}

test('a price that changes at every search asks at most once', () => {
  let n = 0, price = 5756.97;
  const moving = (id) => { n++; const old = price; price = n % 2 ? price + 117.51 : price - 5.17; return { kind: price > old ? 'CHANGED' : 'SAME', offer: { offerId: `DFL.${n}` }, oldTotal: old, newTotal: price }; };
  assert.ok(openPage(moving, 'DFL.0').questions <= 1);
  n = 0; price = 5756.97;
  const falling = (id) => { n++; const old = price; price -= 5.17; return { kind: 'SAME', offer: { offerId: `DFL.f${n}` }, oldTotal: old, newTotal: price }; };
  const r = openPage(falling, 'DFL.0');
  assert.equal(r.questions, 0);
  assert.equal(r.quiet, 1, 'one quiet line, one own request per page');
});

test('the step: cheaper switches with the fall, dearer asks, gone says so, shared keeps', () => {
  assert.deepEqual(own.againStep({ kind: 'SAME', offer: { offerId: 'b' }, oldTotal: 5756.97, newTotal: 5751.8 }), { action: 'switch', offerId: 'b', fellBy: 5.17, newTotal: 5751.8 });
  assert.equal(own.againStep({ kind: 'SAME', offer: { offerId: 'b' }, oldTotal: 10, newTotal: 10 }).fellBy, null);
  assert.equal(own.againStep({ kind: 'CHANGED', offer: { offerId: 'c' }, oldTotal: 10, newTotal: 12 }).action, 'ask');
  assert.equal(own.againStep({ kind: 'GONE', offer: null, oldTotal: 10, newTotal: null }).action, 'gone');
  assert.equal(own.againStep({ kind: 'SHARED', offer: null, oldTotal: 10, newTotal: null }).action, 'keep');
});

test('web and app use the flow and mark every offer they switch to', () => {
  assert.match(web, /ownedOffers\.current\.mark\(id\)/);
  assert.match(web, /ownedOffers\.current\.ask\(offerId\)/);
  assert.match(app, /owned\.current\.mark\(next\); setAgain\(null\)/);
  assert.match(app, /owned\.current\.mark\(step\.offerId\)/);
  assert.ok(app.indexOf('const owned = useRef') < app.indexOf('flightsApi.again(id)'), 'owned is declared before the again effect');
});

test('web and app helpers are the same file', async () => {
  const a = await readFile(new URL('../src/lib/flight-own.ts', import.meta.url), 'utf8');
  const b = await readFile(new URL('../../mobile/src/features/flights/own.ts', import.meta.url), 'utf8');
  assert.equal(a, b);
});
