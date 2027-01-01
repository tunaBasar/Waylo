import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const load = async (p, swap = s => s) => {
  const src = ts.transpileModule(swap(await readFile(new URL(p, import.meta.url), 'utf8')),
    { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 } }).outputText;
  return import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'));
};
const o = await load('../src/lib/hotel-outlook.ts', s => s.replace("import { api } from './api';", 'const api = {};'));
const w = await load('../src/lib/earnings-when.ts');

test('D137 item 3: "15-20 Şubat satışa kapalı: fiyat yok", hotel name only for chains', () => {
  assert.equal(o.closedRangeText({ from: '2027-02-15', to: '2027-02-20', nights: 6, reason: 'NO_PRICE' }), '15-20 Şubat satışa kapalı: fiyat yok');
  assert.equal(o.rangeText('2027-01-30', '2027-02-02'), '30 Ocak - 2 Şubat');
  assert.equal(o.rangeText('2027-02-15', '2027-02-15'), '15 Şubat');
  const one = { hotels: [{ hotelId: 'a', name: 'Kaş', closed: [{ from: '2027-02-15', to: '2027-02-20', nights: 6, reason: 'NO_ROOMS' }] }] };
  assert.equal(o.emptyDayLines(one)[0].text, '15-20 Şubat satışa kapalı: satışa açık oda yok');
  const two = { hotels: [...one.hotels, { hotelId: 'b', name: 'Bodrum', closed: [{ from: '2027-03-01', to: '2027-03-02', nights: 2, reason: 'NO_PRICE' }] }] };
  assert.equal(o.emptyDayLines(two)[1].text, 'Bodrum: 1-2 Mart satışa kapalı: fiyat yok');
  assert.deepEqual(o.emptyDayLines(null), []);
  assert.equal(o.occupancyText('62.5'), '%62,5');
});

test('s1/s6: each earning says its order and when it arrives', () => {
  assert.equal(w.earningOrderText({ orderId: '1f3280a4-aaaa' }), 'Sipariş #1f3280a4');
  assert.match(w.earningWhenText({ escrowState: 'HELD', releasedAt: null }), /kodu girişte okutulunca açılır/);
  assert.match(w.earningWhenText({ escrowState: 'RELEASED', releasedAt: 'x', providerSettledAmount: '100', wayloPayableAmount: 0 }), /iyzico banka hesabınıza/);
  assert.match(w.earningWhenText({ escrowState: 'RELEASED', releasedAt: 'x', wayloPayableAmount: '50' }), /çekilebilir bakiyede/);
  assert.equal(w.earningWhenText({ escrowState: 'REFUNDED', releasedAt: null }), null);
  assert.match(w.STOPAJ_VS_KONAKLAMA, /tutarları aynı görünebilir/);
});
