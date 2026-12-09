import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/withholding.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const w = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

test('default month is the previous month in Istanbul', () => {
  assert.equal(w.defaultReportMonth(new Date('2026-12-08T10:00:00Z')), '2026-11');
  assert.equal(w.defaultReportMonth(new Date('2027-01-15T10:00:00Z')), '2026-12');
  // 31 Dec 22:30 UTC is already 1 Jan in Istanbul
  assert.equal(w.defaultReportMonth(new Date('2026-12-31T22:30:00Z')), '2026-12');
});

test('month validation', () => {
  assert.equal(w.isValidMonth('2026-11'), true);
  assert.equal(w.isValidMonth('2026-13'), false);
  assert.equal(w.isValidMonth(''), false);
});

test('due date and note', () => {
  assert.equal(w.formatDueDate('2026-12-26'), '26.12.2026');
  assert.equal(w.dueNote('2026-12-26'), 'Kesilen stopaj, muhtasar ve prim hizmet beyannamesi ile 26.12.2026 tarihine kadar beyan edilir.');
});

test('TL format', () => {
  assert.equal(w.formatTl(1234.5), '1.234,50 TL');
  assert.equal(w.formatTl('12.3'), '12,30 TL');
  assert.equal(w.formatTl(1234567.891), '1.234.567,89 TL');
  assert.equal(w.formatTl(0), '0,00 TL');
  assert.equal(w.formatTl(-5), '-5,00 TL');
});

test('csv file name and paths', () => {
  assert.equal(w.csvFileName('2026-11'), 'stopaj-2026-11.csv');
  assert.equal(w.csvPath('2026-11'), '/api/admin/withholding-tax.csv?month=2026-11');
  assert.equal(w.reportPath('2026-11'), '/api/admin/withholding-tax?month=2026-11');
  assert.equal(w.EMPTY_MONTH_TEXT, 'Bu ay için stopaj kaydı yok.');
});

test('partner row shows a negative Stopaj line only when withheld', () => {
  assert.deepEqual(w.withholdingLine({ withholdingTaxAmount: 12.5 }), { label: 'Stopaj (%1)', amount: -12.5 });
  assert.equal(w.withholdingLine({ withholdingTaxAmount: 0 }), null);
  assert.equal(w.withholdingLine({}), null);
  assert.equal(w.withholdingLine({ withholdingTaxAmount: null }), null);
});

test('withholding status text', () => {
  assert.equal(w.withholdingStatusText('WITHHOLD'), 'Kesilir');
  assert.equal(w.withholdingStatusText('EXEMPT', 'Esnaf muaflığı'), 'Muaf (Esnaf muaflığı)');
  assert.equal(w.withholdingStatusText('EXEMPT', null), 'Muaf');
});

test('exempt text carries the document, total line only when positive', () => {
  assert.equal(w.withholdingStatusText('EXEMPT', 'Esnaf', 'doc-1'), 'Muaf (Esnaf), Belge: doc-1');
  assert.deepEqual(w.withholdingTotalLine({ totalWithholdingTax: 3 }), { label: 'Stopaj (%1)', amount: -3 });
  assert.equal(w.withholdingTotalLine({}), null);
});
