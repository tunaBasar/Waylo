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
const notes = await load('app-notifications');

const t0 = Date.parse('2026-12-03T10:00:00Z');

test('splitErrorText uses the reason from the error details', () => {
  const err = reason => ({ status: 422, code: 'ORDER_NOT_SPLITTABLE', message: 'x', body: { details: reason ? { reason } : null } });
  assert.equal(split.splitErrorText(err('HOLD_EXPIRED')), 'Bu siparişin ayırma süresi doldu. Sepetten yeniden sipariş oluşturun.');
  assert.equal(split.splitErrorText(err('NOT_AWAITING_PAYMENT')), 'Ödenmiş ya da iptal edilmiş sipariş bölüşülemez.');
  assert.equal(split.splitErrorText(err('PAYMENT_STARTED')), 'Ödemesi başlamış sipariş bölüşülemez.');
  assert.equal(split.splitErrorText(err('WINDOW_PASSED')), 'Bölüşme süresi geçti.');
  assert.match(split.splitErrorText(err('UNKNOWN')), /bölüşülemez/);
  assert.match(split.splitErrorText(err()), /bölüşülemez/);
});

test('payTimeLeft shows minutes and disappears at expiry', () => {
  assert.equal(split.payTimeLeft('PENDING', '2026-12-03T10:12:00Z', t0), 'Ödeme için 12 dk');
  assert.equal(split.payTimeLeft('PENDING', '2026-12-03T10:00:10Z', t0), 'Ödeme için 1 dk');
  assert.equal(split.payTimeLeft('PENDING', '2026-12-03T11:05:00Z', t0), 'Ödeme için 1 sa 5 dk');
  assert.equal(split.payTimeLeft('PENDING', '2026-12-03T09:59:00Z', t0), null);
  assert.equal(split.payTimeLeft('CONFIRMED', '2026-12-03T10:12:00Z', t0), null);
  assert.equal(split.payTimeLeft('PENDING', null, t0), null);
});

test('expired unpaid order hides the split offer and names the reason', () => {
  assert.match(split.expiredSplitReason('PENDING', '2026-12-03T09:59:00Z', t0), /ayırma süresi doldu/);
  assert.match(split.expiredSplitReason('EXPIRED', null, t0), /ayırma süresi doldu/);
  assert.equal(split.expiredSplitReason('PENDING', '2026-12-03T10:12:00Z', t0), null);
  assert.equal(split.expiredSplitReason('CONFIRMED', '2026-12-03T09:00:00Z', t0), null);
  assert.equal(split.canOfferSplit({ status: 'PENDING', holdExpiresAt: '2026-12-03T10:12:00Z' }, true, t0), true);
  assert.equal(split.canOfferSplit({ status: 'PENDING', holdExpiresAt: '2026-12-03T09:59:00Z' }, true, t0), false);
  assert.equal(split.canOfferSplit({ status: 'PENDING' }, true, t0), true);
  assert.equal(split.canOfferSplit({ status: 'PENDING', holdExpiresAt: '2026-12-03T10:12:00Z' }, false, t0), false);
});

test('notification bell: unread count, badge, destination', () => {
  const list = [
    { id: '1', type: 'EMAIL', subject: 'Bölüşme daveti', body: 'b', status: 'SENT', createdAt: '2026-12-03T09:00:00Z', sentAt: null },
    { id: '2', type: 'EMAIL', subject: 'Pay ödeme kodu', body: 'b', status: 'SENT', createdAt: '2026-12-03T10:00:00Z', sentAt: null, bookingId: 'o1' },
  ];
  assert.equal(notes.unreadCount(list, null), 2);
  assert.equal(notes.unreadCount(list, '2026-12-03T09:30:00Z'), 1);
  assert.equal(notes.unreadCount(list, '2026-12-03T10:00:00Z'), 0);
  assert.equal(notes.unreadCount([], null), 0);
  assert.equal(notes.badgeText(0), '');
  assert.equal(notes.badgeText(3), '3');
  assert.equal(notes.badgeText(12), '9+');
  assert.equal(notes.notificationHref(list[0]), '/split-invitations');
  assert.equal(notes.notificationHref(list[1]), '/orders');
  assert.equal(notes.notificationHref({ subject: 'Yeni arkadaşlık isteği' }), '/friends');
  assert.equal(notes.notificationHref({ subject: 'Güvenlik' }), null);
});
test('y5: the bell entry of a company cancel links to the orders like the others', () => {
  assert.equal(notes.notificationHref({ subject: 'Seferiniz iptal edildi', bookingId: 'o1' }), '/orders');
  assert.equal(notes.notificationHref({ subject: 'Your trip was cancelled' }), '/orders');
  assert.equal(notes.notificationHref({ subject: 'Yeni giriş' }), null);
});
