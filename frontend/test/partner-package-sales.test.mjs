import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function load() {
  const source = await readFile(new URL('../src/lib/partner-package-sales.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

test('package sales get the chip text, normal sales none', async () => {
  const { packageSaleText } = await load();
  assert.equal(packageSaleText({ curatedPackageId: 'p1', curatedPackageTitle: 'Bodrum kaçamağı' }), 'Hazır paket: Bodrum kaçamağı');
  assert.equal(packageSaleText({ curatedPackageId: 'p1', curatedPackageTitle: null }), 'Hazır paket');
  assert.equal(packageSaleText({ curatedPackageId: 'p1', curatedPackageTitle: '  ' }), 'Hazır paket');
  assert.equal(packageSaleText({ curatedPackageId: null, curatedPackageTitle: null }), null);
  assert.equal(packageSaleText({}), null);
});
