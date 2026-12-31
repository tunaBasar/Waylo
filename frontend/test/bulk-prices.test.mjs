import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/bulk-prices.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const { bulkFormErrors, parseBulkValue, changedNightsText, operationText, warningText, weekdaysText, rangeText } =
  await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

const ok = { hotelIds: ['h'], from: '2027-02-01', to: '2027-02-28', weekdays: [5, 6], action: 'PERCENT_UP', value: '10' };

test('parseBulkValue reads Turkish amounts', () => {
  assert.equal(parseBulkValue('1.250,50'), 1250.5);
  assert.equal(parseBulkValue('10'), 10);
  assert.equal(parseBulkValue('0'), null);
  assert.equal(parseBulkValue('abc'), null);
});

test('form errors', () => {
  assert.deepEqual(bulkFormErrors(ok, '2027-01-01'), {});
  assert.ok(bulkFormErrors({ ...ok, hotelIds: [] }, '2027-01-01').hotels);
  assert.ok(bulkFormErrors({ ...ok, weekdays: [] }, '2027-01-01').weekdays);
  assert.ok(bulkFormErrors({ ...ok, from: '2026-12-01' }, '2027-01-01').from);
  assert.ok(bulkFormErrors({ ...ok, action: 'PERCENT_DOWN', value: '100' }, '2027-01-01').value);
  assert.ok(bulkFormErrors({ ...ok, to: '2028-03-01' }, '2027-01-01').to);
});

test('undo refusal names the nights and says nothing changed', () => {
  const nights = [{ hotelId: 'a', roomTypeId: 'r', ratePlanId: 'p', stayDate: '2027-02-05' }];
  const text = changedNightsText(nights, () => 'Deniz Otel');
  assert.match(text, /Deniz Otel 05\.02\.2027/);
  assert.match(text, /Hiçbir fiyat değiştirilmedi\.$/);
  const many = Array.from({ length: 12 }, (_, i) => ({ ...nights[0], stayDate: `2027-02-${String(i + 1).padStart(2, '0')}` }));
  assert.match(changedNightsText(many, () => 'X'), /ve 2 gece daha/);
});

test('texts', () => {
  assert.equal(operationText({ action: 'PERCENT_UP', value: 10, rounding: 50 }), "%10 artış, 50'ye yuvarla");
  assert.equal(weekdaysText([1, 2, 3, 4, 5, 6, 7]), 'Her gün');
  assert.equal(weekdaysText([6, 7]), 'Cmt, Paz');
  assert.match(warningText({ code: 'BIG_CHANGE', message: '3 prices change by more than 50%' }), /^3 fiyat/);
  assert.equal(rangeText(null, null), '-');
});
