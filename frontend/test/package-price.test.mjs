import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

// CURATED-PACKAGES-CONTRACT 7 price line; same cases as mobile/__tests__/package-price.test.ts.
async function mod() {
  const source = await readFile(new URL('../src/lib/package-price.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}
const norm = (s) => (s ?? '').replace(/\u00a0/g, ' ');
const day = (date, amount, available = true) => ({ date, available, price: amount === null ? null : { amount, currency: 'TRY' } });
const TODAY = '2026-12-14';
const open = { startFrom: null, startTo: null };

test('cheapest run of consecutive available nights wins', async () => {
  const { cheapestStay } = await mod();
  const days = [day('2026-12-14', 1000), day('2026-12-15', 1000), day('2026-12-16', 500), day('2026-12-17', 600), day('2026-12-18', 2000)];
  const r = cheapestStay(days, 2, open, TODAY);
  assert.deepEqual(r, { total: 1100, currency: 'TRY', checkIn: '2026-12-16' });
});

test('a run is broken by an unavailable or unpriced night and needs all its nights in the calendar', async () => {
  const { cheapestStay } = await mod();
  assert.equal(cheapestStay([day('2026-12-14', 100), day('2026-12-15', 100, false), day('2026-12-16', 100)], 2, open, TODAY), null);
  assert.equal(cheapestStay([day('2026-12-14', 100), day('2026-12-15', null)], 2, open, TODAY), null);
  assert.equal(cheapestStay([day('2026-12-14', 100)], 2, open, TODAY), null);
});

test('check-in stays inside the package window and never before today', async () => {
  const { cheapestStay } = await mod();
  const days = [day('2026-12-13', 10), day('2026-12-14', 50), day('2026-12-15', 50), day('2026-12-16', 20), day('2026-12-17', 20), day('2026-12-18', 20)];
  assert.equal(cheapestStay(days, 1, open, TODAY).checkIn, '2026-12-16');
  assert.equal(cheapestStay(days, 1, { startFrom: '2026-12-17', startTo: null }, TODAY).checkIn, '2026-12-17');
  assert.equal(cheapestStay(days, 1, { startFrom: null, startTo: '2026-12-15' }, TODAY).checkIn, '2026-12-14');
  assert.equal(cheapestStay(days, 1, { startFrom: '2027-01-01', startTo: null }, TODAY), null);
});

test('mixed currencies, empty or failed calendars and bad nights give no price', async () => {
  const { cheapestStay } = await mod();
  assert.equal(cheapestStay([day('2026-12-14', 100), { date: '2026-12-15', available: true, price: { amount: 100, currency: 'EUR' } }], 2, open, TODAY), null);
  assert.equal(cheapestStay([], 2, open, TODAY), null);
  assert.equal(cheapestStay(null, 2, open, TODAY), null);
  assert.equal(cheapestStay([day('2026-12-14', 100)], 0, open, TODAY), null);
});

test('price line text with Turkish grouping and TL', async () => {
  const { priceLineText } = await mod();
  assert.equal(norm(priceLineText({ total: 4500, currency: 'TRY', checkIn: TODAY }, 3)), "2 yetişkin · 3 gece konaklama 4.500 TL'den");
  assert.equal(norm(priceLineText({ total: 1234.6, currency: 'TRY', checkIn: TODAY }, 2)), "2 yetişkin · 2 gece konaklama 1.235 TL'den");
  assert.equal(priceLineText(null, 2), null);
});

test('addDays crosses month ends and istanbulToday is an ISO date', async () => {
  const { addDays, istanbulToday } = await mod();
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('bad', 1), null);
  assert.match(istanbulToday(), /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(istanbulToday(new Date('2026-12-14T22:30:00Z')), '2026-12-15');
});
