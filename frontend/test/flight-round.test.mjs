import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

// flight-round imports ./cart (types only) and ./plan (legCartTotal): stub the plan module with the real tripMatches rule.
async function loadRound() {
  let source = await readFile(new URL('../src/lib/flight-round.ts', import.meta.url), 'utf8');
  source = source.replace(/^import type .*$/m, '').replace(/^import \{ legCartTotal \} from '\.\/plan';$/m, `
const legCartTotal = (items, offers) => {
  let total = 0, currency = null, found = false;
  for (const i of items) {
    if (!offers.some(o => i.vertical === 'FLIGHT' && i.trip && i.trip.flightNumber === o.flightNumber && i.trip.departureDate === o.departureTime.slice(0, 10))) continue;
    found = true; total += i.amount ?? 0; currency = currency ?? i.currency;
  }
  return found ? { total, currency: currency ?? 'TRY' } : null;
};`);
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}
async function loadRecent() {
  const source = await readFile(new URL('../src/lib/recent-searches.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}
const round = await loadRound();
const recent = await loadRecent();

test('URL: trip=round with a valid returnDate is round trip, anything else is one-way', () => {
  assert.equal(round.returnDateOf('round', '2026-12-12'), '2026-12-12');
  assert.equal(round.returnDateOf(null, '2026-12-12'), null);
  assert.equal(round.returnDateOf('round', null), null);
  assert.equal(round.returnDateOf('round', 'soon'), null);
  assert.equal(round.returnDateOf('oneway', '2026-12-12'), null);
});

test('query string round trip: one-way links stay as they are', () => {
  const one = round.flightsQuery({ from: 'IST', to: 'AYT', date: '2026-12-08', adults: 1, returnDate: null }).toString();
  assert.equal(one, 'from=IST&to=AYT&date=2026-12-08');
  const rt = round.flightsQuery({ from: 'IST', to: 'AYT', date: '2026-12-08', adults: 2, returnDate: '2026-12-12' });
  assert.equal(rt.get('trip'), 'round');
  assert.equal(rt.get('returnDate'), '2026-12-12');
  assert.equal(rt.get('adults'), '2');
  assert.equal(round.returnDateOf(rt.get('trip'), rt.get('returnDate')), '2026-12-12');
});

test('return date validation', () => {
  const today = '2026-12-03';
  assert.equal(round.returnDateError('2026-12-08', '', today), 'Dönüş tarihini seçin.');
  assert.equal(round.returnDateError('2026-12-08', null, today), 'Dönüş tarihini seçin.');
  assert.equal(round.returnDateError('2026-12-08', '2026-12-07', today), 'Dönüş tarihi gidiş tarihinden önce olamaz.');
  assert.equal(round.returnDateError('2026-12-01', '2026-12-02', today), 'Geçmiş bir tarih seçilemez.');
  assert.equal(round.returnDateError('2026-12-08', '2026-12-08', today), null);
  assert.equal(round.returnDateError('2026-12-08', '2026-12-12', today), null);
  assert.equal(round.clampReturn('2026-12-10', '2026-12-08'), '2026-12-10');
  assert.equal(round.clampReturn('2026-12-08', '2026-12-12'), '2026-12-12');
});

test('leg titles', () => {
  assert.equal(round.legTitle('out', 'IST', 'AYT', '2026-12-08'), 'Gidiş: IST → AYT, 8 Aralık');
  assert.equal(round.legTitle('back', 'AYT', 'IST', '2026-12-12'), 'Dönüş: AYT → IST, 12 Aralık');
});

test('offer link carries the back target, only internal results links are accepted back', () => {
  const back = '/flights?from=IST&to=AYT&date=2026-12-08&trip=round&returnDate=2026-12-12';
  const href = round.offerHref('o 1', 2, back);
  assert.ok(href.startsWith('/flights/offer?id=o%201&adults=2&back='));
  const q = new URLSearchParams(href.split('?')[1]);
  assert.equal(round.safeBack(q.get('back')), back);
  assert.equal(round.safeBack('https://evil.example/flights?x=1'), null);
  assert.equal(round.safeBack('//evil.example'), null);
  assert.equal(round.safeBack('/orders'), null);
  assert.equal(round.safeBack(null), null);
  assert.equal(round.offerHref('o1', 1), '/flights/offer?id=o1&adults=1');
});

const item = (n, date, amount, currency = 'TRY') => ({ id: n, vertical: 'FLIGHT', label: n, amount, currency, request: {}, trip: { flightNumber: n, departureDate: date } });
const offer = (n, iso) => ({ flightNumber: n, departureTime: iso });

test('both legs in the cart: summary with the sum; one leg, none or mixed currency: nothing', () => {
  const out = [offer('TK1', '2026-12-08T08:00:00Z')];
  const back = [offer('TK2', '2026-12-12T08:00:00Z')];
  const items = [item('TK1', '2026-12-08', 1700), item('TK2', '2026-12-12', 1700)];
  const text = round.bothInCartText(items, out, back);
  assert.match(text, /^Gidiş ve dönüş sepette: /);
  assert.match(text, /3\.400/);
  assert.equal(round.bothInCartText([items[0]], out, back), null);
  assert.equal(round.bothInCartText([], out, back), null);
  assert.equal(round.bothInCartText([item('TK1', '2026-12-08', 10), item('TK2', '2026-12-12', 10, 'EUR')], out, back), null);
});

test('recent searches keep the return date; old entries and junk are one-way', () => {
  const base = { from: 'IST', to: 'AYT', fromLabel: 'Istanbul', toLabel: 'Antalya', date: '2026-12-08' };
  const raw = JSON.stringify({ flight: [{ ...base, adults: 2, returnDate: '2026-12-12' }, base, { ...base, returnDate: '2026-12-01' }, { ...base, returnDate: 'x' }] });
  const parsed = recent.parseRecent(raw, '2026-12-03').flight;
  assert.equal(parsed[0].returnDate, '2026-12-12');
  assert.equal(parsed[1].returnDate, undefined);
  assert.equal(parsed[2].returnDate, undefined);
  assert.equal(parsed[3].returnDate, undefined);
  assert.equal(recent.flightRecentReturn({ date: '2026-12-08', returnDate: '2026-12-08' }), '2026-12-08');
  assert.equal(recent.chipText('flight', { ...base, returnDate: '2026-12-12' }), 'IST ⇄ AYT · 8 Ara-12 Ara');
  assert.equal(recent.chipText('flight', base), 'IST → AYT · 8 Ara');
  assert.match(recent.chipLabel('flight', { ...base, returnDate: '2026-12-12' }), /12 Aralık dönüş/);
  // one-way and round trip of the same route are different searches
  assert.equal(recent.addRecent([base], { ...base, returnDate: '2026-12-12' }).length, 2);
  assert.equal(recent.addRecent([{ ...base, returnDate: '2026-12-12' }], { ...base, returnDate: '2026-12-12' }).length, 1);
});
