import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function load(name) {
  const source = (await readFile(new URL(`../src/lib/${name}.ts`, import.meta.url), 'utf8')).replace(/^import .*\.\/api.*$/m, 'const api = {};');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}
const split = await load('split');
const friends = await load('friends');

test('equalShares rounds down to kurus and gives the remainder to the owner', () => {
  assert.deepEqual(split.equalShares(100, 2), [33.34, 33.33, 33.33]);
  assert.deepEqual(split.equalShares(90, 2), [30, 30, 30]);
  assert.deepEqual(split.equalShares(0.1, 2), [0.04, 0.03, 0.03]);
  assert.deepEqual(split.equalShares(100, 0), []);
  const s = split.equalShares(1234.57, 4);
  assert.equal(Math.round(s.reduce((a, b) => a + b, 0) * 100), 123457);
});

test('deadlineCountdown', () => {
  const now = Date.parse('2026-11-29T10:00:00Z');
  assert.equal(split.deadlineCountdown('2026-11-29T13:12:00Z', now), '3 sa 12 dk kaldı');
  assert.equal(split.deadlineCountdown('2026-11-29T10:12:00Z', now), '12 dk kaldı');
  assert.equal(split.deadlineCountdown('2026-11-29T09:59:00Z', now), 'Süre doldu');
});

test('labels, consent code and offer rules', () => {
  assert.equal(split.shareStatusLabel('PAID'), 'Ödendi');
  assert.equal(split.shareStatusLabel('X'), 'X');
  assert.equal(split.splitStatusLabel('OPEN'), 'Ödemeler sürüyor');
  assert.equal(split.isValidConsentCode('123456'), true);
  assert.equal(split.isValidConsentCode('12345'), false);
  assert.equal(split.isValidConsentCode('12345a'), false);
  assert.equal(split.canOfferSplit({ status: 'PENDING' }, true), true);
  assert.equal(split.canOfferSplit({ status: 'PENDING', shared: true }, false), false);
  assert.equal(split.canOfferSplit({ status: 'CONFIRMED' }, true), false);
});

test('friend email check and neutral text', () => {
  assert.equal(friends.isLikelyEmail(' a@b.co '), true);
  assert.equal(friends.isLikelyEmail('abc'), false);
  assert.match(friends.FRIEND_REQUEST_NEUTRAL_TEXT, /varsa/);
});

test('every backend split error code has a Turkish message', () => {
  const codes = ['SPLIT_NOT_FRIENDS', 'SPLIT_HOLD_UNAVAILABLE', 'CONSENT_CODE_INVALID', 'SPLIT_EXISTS', 'SPLIT_NOT_OPEN', 'SHARE_STATE_INVALID',
    'SHARE_ALREADY_PAID', 'SPLIT_PARTICIPANTS_INVALID', 'ORDER_NOT_SPLITTABLE', 'CONSENT_CODE_REQUIRED', 'CONSENT_NOT_NEEDED', 'FRIENDS_UNAVAILABLE'];
  for (const code of codes) assert.notEqual(split.splitErrorText({ code, message: 'english' }), 'english');
  assert.equal(split.splitErrorText({ code: 'X', message: 'boom' }), 'boom');
});

test('orderIsSplit: only an explicit true triggers the split fetch', () => {
  assert.equal(split.orderIsSplit({ split: true }), true);
  assert.equal(split.orderIsSplit({ split: false }), false);
  assert.equal(split.orderIsSplit({}), false);
  assert.equal(split.orderIsSplit({ split: null }), false);
});

test('rate limit and split codes have ASCII client texts', () => {
  assert.equal(split.splitErrorText({ code: 'FRIEND_REQUEST_LIMIT' }), 'Bugün çok fazla arkadaşlık isteği gönderdiniz. Yarın tekrar deneyin.');
  assert.equal(split.splitErrorText({ code: 'CONSENT_REQUEST_LIMIT' }), 'Çok fazla onay kodu istendi. Bir saat sonra tekrar deneyin.');
  assert.equal(split.splitErrorText({ code: 'ORDER_IS_SPLIT' }), 'Bu sipariş bölüştürüldü, herkes kendi payını öder.');
});

test('a DUFFEL flight in the order shows the reason instead of the split button', () => {
  const text = 'Havayolu bu uçuşun fiyatını kısa süre tuttuğu için hesap bölüştürülemez.';
  assert.equal(split.splitBlockedText([{ vertical: 'HOTEL' }, { vertical: 'FLIGHT', flight: { supplier: 'DUFFEL' } }]), text);
  assert.equal(split.splitBlockedText([{ vertical: 'FLIGHT', flight: { supplier: 'WAYLO' } }, { vertical: 'BUS' }]), null);
  assert.equal(split.splitBlockedText(undefined), null);
});
test('B4: cancelling an open split lists each payer with the full share that goes back', () => {
  const sh = (status, amount, displayName, paidByDisplayName = null) => ({ status, amount, currency: 'TRY', displayName, paidByDisplayName });
  assert.deepEqual(split.splitRefundRows([sh('PAID', 600, 'Ece K.'), sh('ACCEPTED', 600, 'Ali V.'), sh('PAID', 400, 'Can D.', 'Ece K.')]),
    [{ name: 'Ece K.', amount: 600, currency: 'TRY' }, { name: 'Ece K.', amount: 400, currency: 'TRY' }]);
  assert.deepEqual(split.splitRefundRows([sh('REFUNDED', 500, 'Ali V.')]), [{ name: 'Ali V.', amount: 500, currency: 'TRY' }]);
  assert.deepEqual(split.splitRefundRows([sh('INVITED', 500, 'Ali V.')]), []);
});

test('D145 weightedShares: same kuruş as the backend, all 1 is equalShares, sum over 10 is refused', () => {
  assert.deepEqual(split.weightedShares(100, [1, 3, 1]), [20, 60, 20]);
  assert.deepEqual(split.weightedShares(100, [1, 2]), [33.34, 66.66]);
  assert.deepEqual(split.weightedShares(100, [1, 1, 1]), split.equalShares(100, 2));
  assert.deepEqual(split.weightedShares(100, [5, 6]), []);
  assert.deepEqual(split.weightedShares(100, [0, 1]), []);
  for (let i = 0; i < 500; i++) {
    const total = (1 + Math.floor(Math.random() * 5_000_000)) / 100;
    const parts = [1 + Math.floor(Math.random() * 3), 1 + Math.floor(Math.random() * 3), 1 + Math.floor(Math.random() * 3)];
    const s = split.weightedShares(total, parts);
    assert.equal(Math.round(s.reduce((a, b) => a + b, 0) * 100), Math.round(total * 100));
  }
});
