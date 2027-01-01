import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const src = async (p) => ts.transpileModule((await readFile(new URL(p, import.meta.url), 'utf8')).replace(/^import .*$/m, 'const api = {};'),
  { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const m = await import(`data:text/javascript;base64,${Buffer.from(await src('../src/lib/guest-document.ts')).toString('base64')}`);
const a = await import(`data:text/javascript;base64,${Buffer.from(await src('../src/lib/guest-arrival.ts')).toString('base64')}`);
const share = await import(`data:text/javascript;base64,${Buffer.from(await src('../src/lib/share.ts')).toString('base64')}`);

const item = { hotelName: 'Mavi Konak', address: 'Liman Cd. 5', city: 'Kaş', phone: '+90 242 000 00 00', checkIn: '2027-01-22', checkOut: '2027-01-24',
  arrivalLines: a.arrivalLinesLite({ checkInFrom: '14:00', checkOutUntil: '12:00' }), names: ['Ayşe Yılmaz', 'Mehmet Yılmaz'], shortCode: 'ABCD2345' };

test('guest document: facts in large letters, no price and no payer', () => {
  const html = m.guestDocumentBody(item);
  for (const s of ['Mavi Konak', 'Liman Cd. 5, Kaş', '+90 242 000 00 00', '22.01.2027', '24.01.2027', 'Giriş 14.00 itibarıyla · Çıkış en geç 12.00', 'Ayşe Yılmaz, Mehmet Yılmaz', 'ABCD-2345', 'Yanınızda kimlik olsun']) assert.ok(html.includes(s), s);
  assert.ok(!/₺|TL|Tutar|Ödeyen|Fiyat/.test(html));
  assert.match(m.GUEST_DOC_CSS, /font-size:16pt/);
});

test('share text has the same facts; missing hours say so once; links are encoded', () => {
  const text = m.guestShareText(item);
  assert.ok(text.startsWith('Otel rezervasyonunuz\nOtel: Mavi Konak'));
  assert.ok(text.includes('Kısa kod: ABCD-2345'));
  const bare = m.guestFacts({ ...item, arrivalLines: [], arrivalMissing: a.ARRIVAL_MISSING, phone: null });
  assert.deepEqual(bare.find(([k]) => k === 'Saatler'), ['Saatler', a.ARRIVAL_MISSING]);
  assert.deepEqual(bare.find(([k]) => k === 'Telefon'), ['Telefon', 'Otel telefonu belirtilmemiş.']);
  assert.equal(share.whatsappHref('a b'), 'https://wa.me/?text=a%20b');
  assert.equal(share.mailtoHref('S', 'x&y'), 'mailto:?subject=S&body=x%26y');
});

test('z5/o3: missing phone says so, the cancel rule and the typed contact are shown', () => {
  const f = m.guestFacts({ ...item, phone: null, freeCancel: 'İade edilmez', contact: 'Deniz, 0555 000 00 00' });
  assert.deepEqual(f.find(([k]) => k === 'Telefon'), ['Telefon', 'Otel telefonu belirtilmemiş.']);
  assert.deepEqual(f.find(([k]) => k === 'İptal koşulu'), ['İptal koşulu', 'İade edilmez']);
  assert.ok(f.some(([k, v]) => k === 'Bir değişiklik olursa arayın' && v.includes('0555')));
});
