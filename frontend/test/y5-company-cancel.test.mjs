import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const load = async (f) => {
  const s = (await readFile(new URL(`../src/lib/${f}`, import.meta.url), 'utf8'))
    .replace(/^import \{ trT, type TFn \} from '\.\/i18n';$/m, "const trT = (s, v) => (v ? s.replace(/\\{(\\w+)\\}/g, (a, k) => (k in v ? String(v[k]) : a)) : s);");
  const { outputText } = ts.transpileModule(s, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
};

test('y5: the refund says when it was sent and what to do, no invented day', async () => {
  const c = await load('cancellation.ts');
  assert.equal(c.refundSentText('2027-01-01T09:10:00Z'),
    'İade bankanıza gönderildi (01.01.2027 12:10). Kartınıza yansıması bankanıza bağlıdır; bir hafta içinde görünmezse bize yazın.');
  assert.match(c.refundSentText(null), /^İade bankanıza gönderildi\. /);
});

test('y5: the help box goes once everything is cancelled; a refunded line shows no tax amount', async () => {
  const box = await readFile(new URL('../src/components/CompanyCancelHelp.tsx', import.meta.url), 'utf8');
  assert.match(box, /every\(\(i\) => !!i\.cancelOutcome\)/);
  assert.match(box, /if \(allGone\) return null/);
  const page = await readFile(new URL('../src/app/(customer)/orders/page.tsx', import.meta.url), 'utf8');
  assert.match(page, /t\('Vergiler dahil'\)\}: \{t\('iade edildi'\)\}/);
  assert.match(page, /SUPPORT_PREFILL_EVENT/);
});

test('y5: flight and car next to "başka sefer" only where our search sells them', async () => {
  const h = await load('company-cancel-help.ts');
  const bus = { id: 'b', vertical: 'BUS', description: 'İstanbul - Ankara, 04.01.2027 09:00, Yeni Yol, koltuk 11', cancelOutcome: 'REFUND', cancelledBy: 'SELLER' };
  assert.deepEqual(h.alternativeActions(bus, null), []);
  assert.deepEqual(h.alternativeActions(bus, {}), []);
  const a = h.alternativeActions(bus, { flight: { from: 'IST', to: 'ANK' }, carCity: 'Ankara' });
  assert.deepEqual(a.map((x) => x.vertical), ['FLIGHT', 'CAR']);
  assert.equal(h.webHref(a[0]), '/flights?from=IST&to=ANK&date=2027-01-04&adults=1');
  assert.equal(h.webHref(a[1]), '/vehicles?city=Ankara&pickup=2027-01-04&return=2027-01-05');
  assert.equal(h.flightPlaceCode([{ iataCode: 'SAW', type: 'airport' }, { iataCode: 'IST', type: 'city' }]), 'IST');
  assert.equal(h.flightPlaceCode([]), null);
});

test('y5: the customer support case shows the order state of this moment', async () => {
  const s = await load('support-order-now.ts');
  const money = (v) => `₺${v.toFixed(2).replace('.', ',')}`;
  assert.equal(s.customerItemLine({ id: 'a', vertical: 'BUS', description: 'x', cancelOutcome: 'REFUND', cancelledBy: 'SELLER', refundAmount: 750, currency: 'TRY' }, money),
    'Otobüs bileti: firma tarafından iptal edildi, ₺750,00 iade edildi');
  assert.equal(s.customerItemLine({ id: 'b', vertical: 'HOTEL', description: 'y' }, money), 'Otel: geçerli');
});
