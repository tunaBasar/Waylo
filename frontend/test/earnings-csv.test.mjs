import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/earnings-csv.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const m = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

const car = { orderItemId: 'a1b2c3d4-0000', vertical: 'CAR', gross: 2400.02, commission: 240, partnerNet: 2140.02, withholdingTaxAmount: 20,
  commissionRate: 0.1, escrowState: 'HELD', currency: 'TRY', heldAt: '2027-01-01T00:10:00Z', releasedAt: null };

test('the car sale explains the missing 260,00 as commission and withholding', () => {
  const fmt = n => n.toFixed(2).replace('.', ',');
  assert.equal(m.netFormula(car, fmt), '2400,02 − 240,00 komisyon − 20,00 stopaj = 2140,02');
  assert.equal(m.netFormula({ ...car, withholdingTaxAmount: null }, fmt), '2400,02 − 240,00 komisyon − 20,00 diğer kesinti = 2140,02');
});

test('CSV for Excel: BOM, semicolons, decimal comma, one line per sale', () => {
  const csv = m.earningsCsv([car], 'TRY', () => ({ vertical: 'Araç', state: 'Beklemede' }));
  assert.ok(csv.startsWith('\uFEFFSipariş kalemi;Tür;Brüt satış;'));
  assert.equal(csv.split('\r\n')[1], 'a1b2c3d4-0000;Araç;2400,02;10,00;240,00;20,00;2140,02;TRY;Beklemede;01.01.2027;');
});

test('a cell starting with = + - @ cannot run in Excel, negative numbers stay numbers', () => {
  assert.equal(m.csvCell('=HYPERLINK("x")'), `"'=HYPERLINK(""x"")"`);
  assert.equal(m.csvCell('@SUM'), "'@SUM");
  assert.equal(m.csvCell('-12,50'), '-12,50');
  assert.equal(m.csvCell('a;b'), '"a;b"');
});

test('the earnings page offers the download and the sum line', async () => {
  const page = await readFile(new URL('../src/app/partner/earnings/page.tsx', import.meta.url), 'utf8');
  assert.match(page, /Muhasebe için CSV indir/);
  assert.match(page, /data-testid="net-formula"/);
});

test('the box names both deductions: 2.000 sold, 200 commission, 18,02 stopaj (s6)', () => {
  const fmt = n => n.toFixed(2).replace('.', ',');
  assert.equal(m.deductionsLine([{ commission: 200, withholdingTaxAmount: 18.02, escrowState: 'HELD' },
    { commission: 50, withholdingTaxAmount: 0, escrowState: 'REFUNDED' }], fmt),
  'Tutarlar komisyon (200,00) ve stopaj (18,02) düşülmüş olarak gösterilir.');
  assert.equal(m.deductionsLine([{ commission: 10, escrowState: 'HELD' }], fmt), 'Tutarlar komisyon (10,00) düşülmüş olarak gösterilir.');
  assert.equal(m.deductionsLine([], fmt), null);
});
