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

const lines = (...a) => m.fareBreakdownLines(...a);

test('one line per group, adds up to the group total without a fee', () => {
  assert.deepEqual(lines(offer, party, 0, offer.groupTotal, trMoney), ['2 yetişkin: kişi başı ₺1.699,00', '1 çocuk: ₺1.274,25', '1 bebek: kucakta ücretsiz']);
});

test('the per-person prices carry the service fee and add up to the shown total to the kuruş', () => {
  const shown = withFee(offer.groupTotal, 49.9, 3);
  assert.equal(shown, 4821.95);
  assert.deepEqual(lines(offer, party, 49.9, shown, trMoney), ['2 yetişkin: kişi başı ₺1.748,90', '1 çocuk: ₺1.324,15', '1 bebek: kucakta ücretsiz']);
  assert.equal(2 * 174890 + 132415, 482195);
  // a foreign currency carries no platform fee
  assert.deepEqual(lines({ ...offer, currency: 'EUR' }, { adults: 1, children: 2, infants: 0 }, 49.9, 1699 + 2548.5, v => String(v)), ['1 yetişkin: 1699', '2 çocuk: kişi başı 1274.25']);
});

test('no lines without childFare, for adults only, or when the parts would not add up', () => {
  assert.equal(lines({ ...offer, childFare: null }, party, 0, offer.groupTotal, trMoney), null);
  assert.equal(lines({ ...offer, childFare: undefined }, party, 0, offer.groupTotal, trMoney), null);
  assert.equal(lines(offer, { adults: 2, children: 0, infants: 0 }, 0, 3398, trMoney), null);
  assert.equal(lines(offer, party, 0, offer.groupTotal + 0.01, trMoney), null);
});

test('infants only', () => {
  const o = { ...offer, children: 0, groupTotal: 3398 };
  assert.deepEqual(lines(o, { adults: 2, children: 0, infants: 2 }, 0, 3398, trMoney), ['2 yetişkin: kişi başı ₺1.699,00', '2 bebek: kucakta ücretsiz']);
});

test('English', () => {
  assert.deepEqual(lines(offer, { adults: 2, children: 2, infants: 1 }, 0, 3398 + 2548.5, enMoney, t), ['2 adults: ₺1,699.00 each', '2 children: ₺1,274.25 each', '1 infant: on a lap, free']);
  assert.deepEqual(lines(offer, { adults: 1, children: 1, infants: 0 }, 10, withFee(1699 + 1274.25, 10, 2), enMoney, t), ['1 adult: ₺1,709.00', '1 child: ₺1,284.25']);
  assert.match(t(m.CHILD_FARE_HINT), /^On Waylo's own flights/);
});

test('joinSentences puts a full stop between a rule and the fee note', async () => {
  const fee = await loadLib('service-fee.ts');
  assert.equal(fee.joinSentences('19.01.2027 11:45 saatine kadar ücretsiz iptal', 'Hizmet bedeli iade edilmez.'), '19.01.2027 11:45 saatine kadar ücretsiz iptal. Hizmet bedeli iade edilmez.');
  assert.equal(fee.joinSentences('İade: ₺100,00.', null), 'İade: ₺100,00.');
  assert.equal(fee.joinSentences(null, 'Hizmet bedeli iade edilmez.'), 'Hizmet bedeli iade edilmez.');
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
