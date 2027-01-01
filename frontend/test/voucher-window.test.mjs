import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

// lib/voucher-window (persona round 01.01.2027): the time the customer comes first, "Geçerli" only while the scan accepts it.
async function load() {
  const source = await readFile(new URL('../src/lib/voucher-window.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}
const t = (s, v) => s.replace(/\{(\w+)\}/g, (_, k) => String(v?.[k] ?? ''));
const f = { fmt: iso => `I(${iso})`, fmtLocal: iso => `L(${iso})`, fmtDay: d => `D(${d})` };
const car = { status: 'ACTIVE', validFrom: '2027-01-02T04:00:00Z', validUntil: '2027-01-04T06:00:00Z' };

test('car voucher: pickup time first, "from when" before the window, the window as a note', async () => {
  const { voucherWindow } = await load();
  const w = voucherWindow(car, { vertical: 'CAR', pickupAt: '2027-01-02T09:00:00' }, 'Geçerli', Date.parse('2027-01-01T00:00:00Z'), t, f);
  assert.equal(w.start, 'Alış: L(2027-01-02T09:00:00)');
  assert.equal(w.status, 'I(2027-01-02T04:00:00Z) tarihinden itibaren geçerli');
  assert.equal(w.note, 'Kodun okutulabildiği süre: I(2027-01-02T04:00:00Z) - I(2027-01-04T06:00:00Z)');
});

test('inside the window the status stays, after it the voucher says it expired; other states are untouched', async () => {
  const { voucherWindow } = await load();
  assert.equal(voucherWindow(car, null, 'Geçerli', Date.parse('2027-01-03T00:00:00Z'), t, f).status, 'Geçerli');
  assert.equal(voucherWindow(car, null, 'Geçerli', Date.parse('2027-01-05T00:00:00Z'), t, f).status, 'Kullanım süresi doldu');
  assert.equal(voucherWindow({ ...car, status: 'REDEEMED' }, null, 'Kullanıldı', 0, t, f).status, 'Kullanıldı');
});

test('hotel shows the check-in day, bus the departure, others no start line', async () => {
  const { voucherWindow } = await load();
  assert.equal(voucherWindow(car, { vertical: 'HOTEL', checkIn: '2027-01-20' }, 'Geçerli', 0, t, f).start, 'Giriş: D(2027-01-20)');
  assert.equal(voucherWindow(car, { vertical: 'BUS', pickupAt: '2027-01-20T08:30:00' }, 'Geçerli', 0, t, f).start, 'Kalkış: L(2027-01-20T08:30:00)');
  assert.equal(voucherWindow(car, { vertical: 'FLIGHT' }, 'Geçerli', 0, t, f).start, null);
});

test('the app twin is the same file apart from its header line', async () => {
  const web = await readFile(new URL('../src/lib/voucher-window.ts', import.meta.url), 'utf8');
  const app = await readFile(new URL('../../mobile/src/features/orders/voucherWindow.ts', import.meta.url), 'utf8');
  const body = s => s.split('\n').filter(l => !l.includes('twin of')).join('\n');
  assert.equal(body(app), body(web));
});

test('s4 item 10: a tour code says it is scanned on the departure day, not a two-day range', async () => {
  const src = await readFile(new URL('../src/lib/voucher-window.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  const w = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
  const t = (k, v = {}) => k.replace(/\{(\w+)\}/g, (_, n) => String(v[n]));
  const f = { fmt: x => x, fmtLocal: x => x.replace('T', ' '), fmtDay: x => x.split('-').reverse().join('.') };
  const r = w.voucherWindow({ status: 'ACTIVE', validFrom: '2027-02-11T21:00:00Z', validUntil: '2027-02-12T21:00:00Z' },
    { vertical: 'TOUR', pickupAt: '2027-02-12T08:55:00' }, 'Geçerli', Date.parse('2027-02-12T06:00:00Z'), t, f);
  assert.equal(r.start, 'Kalkış: 2027-02-12 08:55:00');
  assert.equal(r.note, 'Kod kalkış günü (12.02.2027) buluşmada okutulur. Turun sonraki günleri için yeniden okutmak gerekmez.');
});
