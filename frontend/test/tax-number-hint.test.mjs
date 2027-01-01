import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/tax-number-hint.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const { taxNumberHint, TAX_NUMBER_11_HINT } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

test('11 digits on a tax certificate get the T.C. hint, 10 digits and other documents do not', () => {
  assert.equal(taxNumberHint('TAX_CERTIFICATE', '12345678901'), TAX_NUMBER_11_HINT);
  assert.equal(taxNumberHint('TAX_CERTIFICATE', '1234567890'), null);
  assert.equal(taxNumberHint('TURSAB_CERTIFICATE', '12345678901'), null);
  assert.match(TAX_NUMBER_11_HINT, /Şirketinizin vergi numarası 10 hanelidir\./);
});

test('all upload forms use it (car, bus, tile for hotel, agency and the application)', async () => {
  for (const p of ['app/partner/car/documents/page.tsx', 'app/partner/bus/documents/page.tsx', 'components/partner/DocumentUploadTile.tsx']) {
    assert.match(await readFile(new URL(`../src/${p}`, import.meta.url), 'utf8'), /taxNumberHint\(/, p);
  }
  for (const p of ['app/partner/documents/page.tsx', 'app/partner/tour/documents/page.tsx', 'app/isletme/basvuru/Wizard.tsx']) {
    assert.match(await readFile(new URL(`../src/${p}`, import.meta.url), 'utf8'), /<DocumentUploadTile [^>]*docType=/, p);
  }
});
