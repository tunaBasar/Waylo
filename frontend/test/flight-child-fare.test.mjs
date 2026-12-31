import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { loadLib } from './_i18n.mjs';

// FLIGHT-CHILDREN-CONTRACT 8 (D124): the child fare comes from the server; the parts add up to the total on the screen.
const { translate } = await loadLib('i18n.ts');
const en = JSON.parse(await readFile(new URL('../src/locales/en.json', import.meta.url), 'utf8'));
const t = (s, v) => translate(en, 'en', s, v);
const m = await loadLib('flight-child-fare.ts');

const nbsp = s => s.replace(/\u00a0/g, ' ');
const trMoney = v => nbsp(new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY', currencyDisplay: 'narrowSymbol' }).format(v));
const enMoney = v => new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'TRY', currencyDisplay: 'narrowSymbol' }).format(v);
const offer = { totalAmount: 1699, childFare: 1274.25, currency: 'TRY', adults: 2, children: 1, infants: 1, groupTotal: 4672.25 };
const party = { adults: 2, children: 1, infants: 1 };
const withFee = (amount, fee, seated) => Math.round((amount + fee * seated) * 100) / 100;

test('breakdown without a service fee adds up to the group total', () => {
  assert.equal(m.fareBreakdownText(offer, party, 0, offer.groupTotal, trMoney),
    '2 yetişkin için kişi başı ₺1.699,00, 1 çocuk için kişi başı ₺1.274,25, 1 bebek kucakta ücretsiz');
});

test('breakdown with the service fee names it and still adds up to the kuruş', () => {
  const shown = withFee(offer.groupTotal, 49.9, 3);
  assert.equal(shown, 4821.95);
  assert.equal(m.fareBreakdownText(offer, party, 49.9, shown, trMoney),
    '2 yetişkin için kişi başı ₺1.748,90, 1 çocuk için kişi başı ₺1.324,15, 1 bebek kucakta ücretsiz (hizmet bedeli dahil)');
  assert.equal(2 * 174890 + 132415, 482195);
  // a foreign currency carries no platform fee
  assert.equal(m.fareBreakdownText({ ...offer, currency: 'EUR' }, party, 49.9, offer.groupTotal, v => String(v)),
    '2 yetişkin için kişi başı 1699, 1 çocuk için kişi başı 1274.25, 1 bebek kucakta ücretsiz');
});

test('no breakdown without childFare, for adults only, or when the parts would not add up', () => {
  assert.equal(m.fareBreakdownText({ ...offer, childFare: null }, party, 0, offer.groupTotal, trMoney), null);
  assert.equal(m.fareBreakdownText({ ...offer, childFare: undefined }, party, 0, offer.groupTotal, trMoney), null);
  assert.equal(m.fareBreakdownText(offer, { adults: 2, children: 0, infants: 0 }, 0, 3398, trMoney), null);
  assert.equal(m.fareBreakdownText(offer, party, 0, offer.groupTotal + 0.01, trMoney), null);
});

test('infants only', () => {
  const o = { ...offer, children: 0, groupTotal: 3398 };
  assert.equal(m.fareBreakdownText(o, { adults: 2, children: 0, infants: 2 }, 0, 3398, trMoney), '2 yetişkin için kişi başı ₺1.699,00, 2 bebek kucakta ücretsiz');
});

test('English', () => {
  assert.equal(m.fareBreakdownText(offer, party, 0, offer.groupTotal, enMoney, t), '2 adults at ₺1,699.00 each, 1 child at ₺1,274.25 each, 1 lap infant free');
  assert.equal(m.fareBreakdownText(offer, { adults: 1, children: 2, infants: 0 }, 10, withFee(1699 + 2548.5, 10, 3), enMoney, t),
    '1 adult at ₺1,709.00 each, 2 children at ₺1,284.25 each (service fee included)');
  assert.match(t(m.CHILD_FARE_HINT), /^On Waylo's own flights/);
});

test('party fare total: the server price, else the child fare for children', () => {
  assert.equal(m.partyFareTotal(offer, 2, 1, 1), 4672.25);
  assert.equal(m.partyFareTotal({ ...offer, groupTotal: 3398, children: 0, infants: 0 }, 2, 1, 1), 4672.25);
  assert.equal(m.partyFareTotal({ totalAmount: 1699, currency: 'TRY', childFare: null }, 2, 1, 0), 5097);
  assert.equal(m.partyFareTotal({ totalAmount: 0.1, currency: 'TRY', childFare: 0.2 }, 1, 1), 0.3);
  assert.deepEqual(m.partyCounts({ adults: 2, childAges: [5], infantAges: [0, 1] }), { adults: 2, children: 1, infants: 2 });
  assert.equal(m.showChildFareHint(0, 0), false);
  assert.equal(m.showChildFareHint(0, 1), true);
});
