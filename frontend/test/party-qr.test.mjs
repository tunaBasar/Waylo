import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

// i3 (01.01.2027): a bus ticket of two passengers has one QR: "Bu kod 2 yolcunun tamamı içindir, binişte bir kez okutulur."
async function load(path) {
  const source = await readFile(new URL(path, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}
const q = await load('../src/lib/party-qr.ts');
const doc = await load('../src/lib/booking-document.ts');

test('seats of the stored bus line and the sentence', () => {
  assert.equal(q.busSeatCount('Ankara - İstanbul, 20.01.2027 09:00, koltuk 1, 2'), 2);
  assert.equal(q.busSeatCount('Ankara - İstanbul, 20.01.2027 09:00, biniş AŞTİ, koltuk 12A'), 1);
  assert.equal(q.busSeatCount('Deniz Otel, Standart oda'), 0);
  assert.equal(q.partyQrNote(2), 'Bu kod 2 yolcunun tamamı içindir, binişte bir kez okutulur.');
  assert.equal(q.partyQrNote(1), null);
});

test('web and app keep the same helper, English exists', async () => {
  const web = await readFile(new URL('../src/lib/party-qr.ts', import.meta.url), 'utf8');
  const app = await readFile(new URL('../../mobile/src/features/orders/partyQr.ts', import.meta.url), 'utf8');
  assert.equal(web, app);
  const en = JSON.parse(await readFile(new URL('../src/locales/en.json', import.meta.url), 'utf8'));
  assert.ok(en['Bu kod {count} yolcunun tamamı içindir, binişte bir kez okutulur.']);
});

test('booking document names it under the QR of a two passenger bus item only', () => {
  const order = { id: 'o1', status: 'CONFIRMED', currency: 'TRY', totalAmount: 1600, createdAt: '2027-01-01T09:00:00Z',
    items: [{ id: 'b1', vertical: 'BUS', description: 'Ankara - İstanbul, 20.01.2027 09:00, koltuk 1, 2', subtotal: 1600, currency: 'TRY' }] };
  const vouchers = [{ orderItemId: 'b1', payload: 'WAYLO-QR-1', status: 'ACTIVE' }];
  const two = doc.bookingDocumentBody(order, vouchers, new Date('2027-01-01T10:00:00Z'), () => '<svg></svg>');
  assert.match(two, /Bu kod 2 yolcunun tamamı içindir, binişte bir kez okutulur\./);
  const one = doc.bookingDocumentBody({ ...order, items: [{ ...order.items[0], description: 'Ankara - İstanbul, koltuk 1' }] }, vouchers, new Date('2027-01-01T10:00:00Z'));
  assert.doesNotMatch(one, /yolcunun tamamı/);
});
