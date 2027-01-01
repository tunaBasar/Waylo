import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/plan-dates.ts', import.meta.url), 'utf8');
const m = await import(`data:text/javascript;base64,${Buffer.from(ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText).toString('base64')}`);

test('exact stay: nights, the to of the address, the problems and the subtitle', () => {
  assert.equal(m.nightsBetween('2027-01-22', '2027-01-25'), 3);
  assert.equal(m.parseTo('2027-01-25', '2027-01-22'), '2027-01-25');
  assert.equal(m.parseTo('2027-01-22', '2027-01-22'), null);
  assert.equal(m.parseTo('2027-03-01', '2027-01-22'), null);
  assert.equal(m.parseTo('x', '2027-01-22'), null);
  assert.equal(m.exactDatesProblem('', '', '2027-01-01'), 'Giriş ve çıkış tarihini seçin.');
  assert.equal(m.exactDatesProblem('2026-12-30', '2027-01-02', '2027-01-01'), 'Giriş tarihi bugünden önce olamaz.');
  assert.equal(m.exactDatesProblem('2027-01-05', '2027-01-05', '2027-01-01'), 'Çıkış, girişten sonra olmalı.');
  assert.equal(m.exactDatesProblem('2027-01-05', '2027-01-08', '2027-01-01'), null);
  assert.equal(m.exactDatesText('2027-01-22', '2027-01-25'), '22.01.2027 - 25.01.2027, 3 gece');
});

test('the app twin is the same file', async () => {
  assert.equal(await readFile(new URL('../../mobile/src/features/plan/planDates.ts', import.meta.url), 'utf8'), source);
});
