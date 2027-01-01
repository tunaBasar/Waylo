// live 01.01: every offer we switched to asked for its own offer request again, so "Yeni fiyatla devam et" came back forever.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const web = await readFile(new URL('../src/app/(customer)/flights/offer/page.tsx', import.meta.url), 'utf8');
const app = await readFile(new URL('../../mobile/src/app/flight/[id].tsx', import.meta.url), 'utf8');

test('web: an offer we switch to counts as our own request', () => {
  const body = web.slice(web.indexOf('const switchOffer = (id: string) => {'), web.indexOf('const onOfferGone'));
  assert.match(body, /ownedOffers\.current\.add\(id\)/);
});

test('app: the new-price button and the silent switch mark the offer as own', () => {
  assert.match(app, /owned\.current\.add\(next\); setAgain\(null\); router\.setParams\(\{ id: next \}\)/);
  assert.match(app, /r\.kind === 'SAME' && r\.offer\) \{ owned\.current\.add\(r\.offer\.offerId\); router\.setParams/);
  assert.ok(app.indexOf('const owned = useRef') < app.indexOf('flightsApi.again(id)'), 'owned is declared before the again effect');
});
