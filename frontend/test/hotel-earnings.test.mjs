import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const load = async (f) => {
  const source = await readFile(new URL(`../src/lib/${f}`, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
};
const { hotelEarningsLines, hotelEarningsNote, NO_HOTEL_LABEL } = await load('hotel-earnings.ts');
const { earningsCsv } = await load('earnings-csv.ts');

const row = (hotelId, hotelName, net) => ({ hotelId, hotelName, currency: 'TRY', items: 1, nights: 2, gross: 1, commission: 0, withholding: 0, net, refunded: 0 });

test('D150: hotels then the total per currency, unknown hotel named', () => {
  const r = { month: '2027-02', from: '2027-02-01', to: '2027-02-28', allHotels: true,
    rows: [row('b', 'Zincir Bodrum', 1781.98), row('k', 'Zincir Kaş', 5791.44), row(null, null, 10)],
    totals: [row(null, null, 7583.42)] };
  const lines = hotelEarningsLines(r);
  assert.deepEqual(lines.map(l => l.hotel), ['Zincir Bodrum', 'Zincir Kaş', NO_HOTEL_LABEL, 'Toplam']);
  assert.equal(lines.at(-1).total, true);
  assert.match(hotelEarningsNote(r), /01\.02\.2027 - 28\.02\.2027/);
  assert.match(hotelEarningsNote(r), /Kazançlar/);
});

test('D150: a hotel manager sees "Toplam (otelleriniz)" and no company promise', () => {
  const r = { month: '2027-02', from: '2027-02-01', to: '2027-02-28', allHotels: false, rows: [row('k', 'Zincir Kaş', 5)], totals: [row(null, null, 5)] };
  assert.equal(hotelEarningsLines(r).at(-1).hotel, 'Toplam (otelleriniz)');
  assert.doesNotMatch(hotelEarningsNote(r), /güvence/i);
});

test('D150: earnings CSV gets an Otel column only when the server named a hotel', () => {
  const base = { orderItemId: 'i', vertical: 'HOTEL', gross: 100, commission: 10, partnerNet: 90, escrowState: 'HELD', heldAt: null, releasedAt: null };
  const label = () => ({ vertical: 'Otel', state: 'Bekliyor' });
  assert.doesNotMatch(earningsCsv([base], 'TRY', label).split('\r\n')[0], /;Otel$/);
  const csv = earningsCsv([{ ...base, hotelName: 'Zincir Kaş' }], 'TRY', label).split('\r\n');
  assert.match(csv[0], /;Otel$/);
  assert.match(csv[1], /;Zincir Kaş$/);
});
