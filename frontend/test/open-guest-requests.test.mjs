import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const src = ts.transpileModule(await readFile(new URL('../src/lib/open-guest-requests.ts', import.meta.url), 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 } }).outputText;
const m = await import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'));

const row = (id, status, vertical = 'HOTEL', startsAt = '2027-01-22') => ({ orderItemId: id, orderId: 'o', vertical, startsAt, status, text: 'x', guestNames: null, answerNote: null, answeredAt: null });

test('only open hotel requests count, earliest stay first', () => {
  const open = m.openHotelRequests([row('a', 'OPEN', 'HOTEL', '2027-01-22'), row('b', 'ACCEPTED'), row('c', 'OPEN', 'CAR'), row('d', 'OPEN', 'HOTEL', '2027-01-02')]);
  assert.deepEqual(open.map(r => r.orderItemId), ['d', 'a']);
});

test('start page sentence', () => {
  assert.equal(m.openRequestsText(1), '1 misafir isteği yanıt bekliyor');
  assert.equal(m.openRequestsText(0), null);
});

test('badge only on Gelenler and only above 0', () => {
  const nav = [{ href: '/partner/arrivals' }, { href: '/partner/orders' }];
  assert.equal(m.withArrivalsBadge(0, nav), nav);
  const out = m.withArrivalsBadge(2, nav);
  assert.equal(out[0].badge, 2);
  assert.equal(out[1].badge, undefined);
});

test('the waiting list leaves out the rows already shown', () => {
  const later = m.openRequestsElsewhere([row('a', 'OPEN'), row('b', 'OPEN')], new Set(['a']));
  assert.deepEqual(later.map(r => r.orderItemId), ['b']);
});
