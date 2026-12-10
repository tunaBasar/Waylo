import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function load() {
  const source = await readFile(new URL('../src/lib/loyalty.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

test('balance text in points and TL', async () => {
  const { balanceText, pointsValue } = await load();
  assert.equal(balanceText(1250), '1.250 puan = 12,50 TL');
  assert.equal(pointsValue(99), 0.99);
});

test('checkout toggle: off by default, 100-point steps, 50 % cap, TRY only', async () => {
  const { applyPoints, maxUsablePoints } = await load();
  assert.deepEqual(applyPoints(1250, 1000, 'TRY', false), { points: 0, discount: 0, newTotal: 1000 });
  assert.deepEqual(applyPoints(1250, 1000, 'TRY', true), { points: 1200, discount: 12, newTotal: 988 });
  assert.equal(maxUsablePoints(100000, 25.98, 'TRY'), 1200);
  assert.equal(maxUsablePoints(100000, 10, 'TRY'), 500);
  assert.equal(maxUsablePoints(1000, 1000, 'EUR'), 0);
  assert.equal(maxUsablePoints(99, 1000, 'TRY'), 0);
});

test('history rows and order lines', async () => {
  const { entryText, orderLoyaltyLines } = await load();
  const e = (type, points, note = null) => ({ id: 'x', type, points, orderId: 'o', orderItemId: null, note, createdAt: '2026-12-08T10:00:00Z' });
  assert.deepEqual(entryText(e('EARN', 980)), { text: 'Kullanılan hizmetten kazanılan puan', delta: '+980' });
  assert.equal(entryText(e('HOLD', -1200)).delta, '-1.200');
  assert.equal(entryText(e('ADJUST', -500, 'Hatalı yükleme')).text, 'Düzeltme: Hatalı yükleme');
  assert.deepEqual(orderLoyaltyLines([e('HOLD', -1250), e('COMMIT', 0, '1250 puan harcandı'), e('EARN', 980)]),
    ['Bu siparişte 1.250 puan kullanıldı', 'Bu siparişten 980 puan kazandınız']);
  assert.deepEqual(orderLoyaltyLines([e('HOLD', -1000), e('RELEASE', 1000)]), []);
});

const entry = (id, type, points, orderId, createdAt, note = null) => ({ id, type, points, orderId, orderItemId: null, note, createdAt });

test('a paid order is one history row: the HOLD points with the COMMIT date', async () => {
  const { historyRows } = await load();
  // newest first, as the API sends it
  const rows = historyRows([
    entry('c', 'COMMIT', 0, 'o1', '2026-12-08T12:00:00Z', '5000 puan harcandı'),
    entry('h', 'HOLD', -5000, 'o1', '2026-12-08T11:00:00Z'),
    entry('a', 'ADJUST', 500, null, '2026-12-01T10:00:00Z', 'Telafi'),
  ]);
  assert.deepEqual(rows, [
    { id: 'c', createdAt: '2026-12-08T12:00:00Z', text: 'Siparişte kullanıldı', delta: '-5.000' },
    { id: 'a', createdAt: '2026-12-01T10:00:00Z', text: 'Düzeltme: Telafi', delta: '+500' },
  ]);
});

test('a HOLD alone stays set aside, HOLD + RELEASE stay two rows, other types are unchanged', async () => {
  const { historyRows } = await load();
  assert.deepEqual(historyRows([entry('h', 'HOLD', -1200, 'o2', '2026-12-08T11:00:00Z')]),
    [{ id: 'h', createdAt: '2026-12-08T11:00:00Z', text: 'Siparişte kullanılmak üzere ayrıldı', delta: '-1.200' }]);
  const two = historyRows([entry('r', 'RELEASE', 1000, 'o3', '2026-12-08T13:00:00Z'), entry('h', 'HOLD', -1000, 'o3', '2026-12-08T12:00:00Z')]);
  assert.deepEqual(two.map(r => [r.text, r.delta]), [['Sipariş tamamlanmadı, puan geri yüklendi', '+1.000'], ['Siparişte kullanılmak üzere ayrıldı', '-1.000']]);
  const other = historyRows([entry('e', 'EARN', 980, 'o4', '2026-12-09T10:00:00Z'), entry('t', 'RETURN', 300, 'o5', '2026-12-09T09:00:00Z')]);
  assert.deepEqual(other.map(r => r.delta), ['+980', '+300']);
});

test('holds and commits only pair inside the same order and never use the note number', async () => {
  const { historyRows } = await load();
  const rows = historyRows([
    entry('c2', 'COMMIT', 0, 'oB', '2026-12-08T15:00:00Z', '9999 puan harcandı'),
    entry('h1', 'HOLD', -300, 'oA', '2026-12-08T14:00:00Z'),
    entry('h2', 'HOLD', -700, 'oB', '2026-12-08T13:00:00Z'),
  ]);
  assert.deepEqual(rows.map(r => [r.id, r.text, r.delta]), [
    ['c2', 'Siparişte kullanıldı', '-700'],
    ['h1', 'Siparişte kullanılmak üzere ayrıldı', '-300'],
  ]);
  // a COMMIT whose HOLD is on another page has no number of its own: the delta stays empty, the note is never parsed
  assert.deepEqual(historyRows([entry('c', 'COMMIT', 0, 'oZ', '2026-12-08T15:00:00Z', '5000 puan harcandı')]).map(r => r.delta), ['']);
  // the server now sends the spent points on the COMMIT row itself: shown even when the HOLD is not on the page, or when paired
  assert.deepEqual(historyRows([entry('c', 'COMMIT', -5000, 'oZ', '2026-12-08T15:00:00Z', '5000 puan harcandı')]).map(r => [r.text, r.delta]), [['Siparişte kullanıldı', '-5.000']]);
  assert.deepEqual(historyRows([entry('c', 'COMMIT', -5000, 'o1', '2026-12-08T12:00:00Z'), entry('h', 'HOLD', -5000, 'o1', '2026-12-08T11:00:00Z')]).map(r => [r.id, r.delta]), [['c', '-5.000']]);
});

test('admin adjustment needs a non-zero number and a reason', async () => {
  const { adjustmentError } = await load();
  assert.match(adjustmentError('0', 'x'), /0 dışında/);
  assert.match(adjustmentError('12a', 'x'), /tam sayı/);
  assert.equal(adjustmentError('-500', ' '), 'Gerekçe zorunlu.');
  assert.equal(adjustmentError('+500', 'Şikâyet telafisi'), null);
});

test('a refused point use shows a formal message, other codes keep the server text', async () => {
  const { loyaltyErrorMessage } = await load();
  assert.match(loyaltyErrorMessage('LOYALTY_CAP', 'Puanla siparişin en fazla yarısı ödenebilir.'), /en fazla yarısı ödenebilir.*kuponu.*Puan kullanımını kapatıp/);
  assert.match(loyaltyErrorMessage('LOYALTY_INSUFFICIENT'), /bakiyeniz/);
  assert.equal(loyaltyErrorMessage('LOYALTY_HOLD_CONFLICT', 'Sunucu metni'), 'Sunucu metni');
  assert.match(loyaltyErrorMessage('LOYALTY_X', ''), /yeniden deneyin/);
});
