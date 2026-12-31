import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const opts = { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } };
const src = await readFile(new URL('../src/lib/business-money.ts', import.meta.url), 'utf8');
const m = await import(`data:text/javascript;base64,${Buffer.from(ts.transpileModule(src, opts).outputText).toString('base64')}`);

const pricing = (rates, days = null) => m.parsePublicPricing({ rates, payoutBusinessDays: days });

test('rows follow the rates that exist, tour only with a TOUR rate', () => {
  const p = pricing([{ vertical: 'CAR', rate: 0.12 }, { vertical: 'HOTEL', rate: 0.1 }]);
  assert.deepEqual(m.moneyRows(p).map(r => [r.key, r.percent]), [['HOTEL', '%10'], ['CAR', '%12']]);
  assert.ok(!m.openingRows(p).some(r => r.key === 'TOUR'));
  const t = pricing([{ vertical: 'TOUR', rate: 0.125 }]);
  assert.deepEqual(m.moneyRows(t).map(r => [r.key, r.percent]), [['TOUR', '%12,5']]);
  assert.ok(m.openingRows(t).some(r => r.key === 'TOUR'));
});

test('no answer from the payment service: no numbers, the explanation stays', () => {
  assert.deepEqual(m.moneyRows(null), []);
  assert.equal(m.payoutPromise(null), null);
  assert.deepEqual(m.openingRows(null).map(r => r.key), ['HOTEL', 'BUS', 'CAR']);
  assert.equal(m.parsePublicPricing(null), null);
  assert.equal(m.parsePublicPricing({ nope: 1 }), null);
});

test('opening sentences follow one pattern and the note names the stopaj', () => {
  const t = m.openingRows(pricing([{ vertical: 'TOUR', rate: 0.1 }])).map(r => r.opens);
  assert.deepEqual(t, ['Girişte misafirin QR kodu okutulduğunda', 'Binişte yolcunun QR kodu okutulduğunda', 'İşletme aracın iadesini onayladığında', 'Kalkış gününde yolcunun bileti okutulduğunda']);
  assert.equal(m.EXAMPLE_NOTE, 'Örnekler yalnızca komisyonu gösterir. Muafiyetiniz yoksa yasal stopaj ayrıca kesilir.');
});

test('car sentence names the return confirmation', () => {
  assert.match(m.openingRows(null).find(r => r.key === 'CAR').opens, /iadesini onayladığında/);
  assert.equal(m.PAYOUT_HOW, 'Talep ettiğinizde banka hesabınıza');
});

test('payout day: empty gives no promise, valid is 1 to 60', () => {
  assert.equal(m.payoutPromise(pricing([], null)), null);
  assert.equal(m.payoutPromise(pricing([], 0)), null);
  assert.equal(m.payoutPromise(pricing([], 61)), null);
  assert.equal(m.payoutPromise(pricing([], 2.5)), null);
  assert.match(m.payoutPromise(pricing([], 3)), /3 iş günü/);
  assert.match(m.payoutPromise(pricing([], 60)), /60 iş günü/);
  assert.equal(m.parsePayoutDaysInput(''), null);
  assert.equal(m.parsePayoutDaysInput(' 7 '), 7);
  for (const bad of ['0', '61', '-1', '1,5', 'abc', '1000']) assert.equal(m.parsePayoutDaysInput(bad), undefined, bad);
});

test('example math rounds half even to the kurus and adds up', () => {
  assert.match(m.exampleText(0.1), /komisyon 100 TL, komisyondan sonra kalan 900 TL/);
  assert.match(m.exampleText(0.125), /komisyon 125 TL, komisyondan sonra kalan 875 TL/);
});

test('rates outside 0..1 and unknown verticals are dropped', () => {
  const p = pricing([{ vertical: 'FLIGHT', rate: 0.1 }, { vertical: 'HOTEL', rate: 1.5 }, { vertical: 'BUS', rate: 0 }, { vertical: 'BUS', rate: 0.08 }]);
  assert.deepEqual(p.rates, [{ vertical: 'BUS', rate: 0.08 }]);
});

test('fetchPublicPricing: failure, bad status and timeout give null', async () => {
  assert.equal(await m.fetchPublicPricing('http://x', async () => { throw new Error('down'); }), null);
  assert.equal(await m.fetchPublicPricing('http://x', async () => ({ ok: false })), null);
  const ok = await m.fetchPublicPricing('http://x', async () => ({ ok: true, json: async () => ({ data: { rates: [{ vertical: 'HOTEL', rate: 0.1 }], payoutBusinessDays: 5 } }) }));
  assert.equal(ok.payoutBusinessDays, 5);
});
