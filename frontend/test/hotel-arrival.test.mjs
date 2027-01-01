import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function load(file) {
  const source = await readFile(new URL(`../src/lib/${file}`, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}
const en = JSON.parse(await readFile(new URL('../src/locales/en.json', import.meta.url), 'utf8'));
const tEn = (s, v) => (en[s] ?? s.split('||')[0]).replace(/\{(\w+)\}/g, (all, k) => (v && k in v ? String(v[k]) : all));
const tTr = (s, v) => s.split('||')[0].replace(/\{(\w+)\}/g, (all, k) => (v && k in v ? String(v[k]) : all));

test('D149: nothing stated gives the one sentence, never a guess', async () => {
  const a = await load('hotel-arrival.ts');
  assert.deepEqual(a.arrivalLines(null, tTr), ['Otel giriş saatini belirtmedi, özel istekle sorun.']);
  assert.deepEqual(a.arrivalLines({ checkOutUntil: '12:00' }, tTr), ['Otel giriş saatini belirtmedi, özel istekle sorun.', 'Çıkış: en geç 12.00']);
  assert.equal(a.arrivalRowText({}, tTr), null);
});

test('D149: stated facts in Turkish and English, the arrivals row', async () => {
  const a = await load('hotel-arrival.ts');
  const f = { checkInFrom: '14:00', checkInUntil: '23:30', checkOutUntil: '12:00', extrasDeposit: 'YES', extrasDepositText: 'gecelik 500 TL' };
  assert.deepEqual(a.arrivalLines(f, tTr), ['Giriş: 14.00 ile 23.30 arası', 'Çıkış: en geç 12.00', 'Otel ekstralar için depozito alır: gecelik 500 TL']);
  assert.deepEqual(a.arrivalLines(f, tEn), ['Check-in: between 14:00 and 23:30', 'Check-out: by 12:00 at the latest', 'The hotel takes a deposit for extras: gecelik 500 TL']);
  assert.deepEqual(a.arrivalLines({ checkInFrom: '15:00', extrasDeposit: 'NO' }, tTr), ['Giriş: 15.00 ve sonrası', 'Otel ekstralar için depozito almaz.']);
  assert.equal(a.arrivalRowText({ checkInFrom: '15:00' }, tTr), 'geliş 15.00 sonrası');
  assert.equal(a.arrivalTime('25:00'), '');
});

test('D149: the hotel desk uses the hotel facts instead of the general sentence', async () => {
  const d = await load('hotel-desk.ts');
  assert.equal(d.hotelDeskLines(true, tTr, ['Giriş: 15.00 ve sonrası']).at(-1), 'Giriş: 15.00 ve sonrası');
  assert.match(d.hotelDeskLines(true, tTr).at(-1), /otel belirler/);
});

test('D149: web and app helpers are twins', async () => {
  const w = await readFile(new URL('../src/lib/hotel-arrival.ts', import.meta.url), 'utf8');
  const m = await readFile(new URL('../../mobile/src/features/orders/hotelArrival.ts', import.meta.url), 'utf8');
  assert.equal(w.split('\n').slice(1).join('\n'), m.split('\n').slice(1).join('\n'));
});

test('s1: partner screens call the helpers without a translator, no context note "||" leaks', async () => {
  const m = await load('hotel-arrival.ts');
  const facts = { checkInFrom: '14:00', checkInUntil: '22:00', checkOutUntil: '12:00', extrasDeposit: 'YES', extrasDepositText: '500 TL' };
  const out = [...Object.entries(m)].filter(([, f]) => typeof f === 'function').flatMap(([, f]) => {
    try { const r = f(facts); return Array.isArray(r) ? r : [r]; } catch { return []; }
  }).filter(x => typeof x === 'string');
  assert.ok(out.length > 0);
  for (const s of out) assert.ok(!s.includes('||'), s);
  assert.ok(out.some(s => s.includes('14.00')));
});
