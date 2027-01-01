import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function load(path) {
  const source = await readFile(new URL(path, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}
const c = await load('../src/lib/document-check.ts');

test('w1 (6): the application lines, missing values are named, never guessed', () => {
  const rows = c.documentCheckRows({ organizationName: 'Örnek Turizm Ltd. Şti.', legalType: 'INDIVIDUAL', ownerName: null,
    documentType: 'Vergi levhası', documentNumber: '0000000000', taxNumberOnDoc: true, place: 'Badem Pansiyon, Bodrum' });
  assert.deepEqual(rows.map(r => r.key), ['title', 'legal', 'owner', 'number', 'type', 'place']);
  assert.equal(rows[1].value, 'Şahıs');
  assert.equal(rows[2].value, c.NOT_IN_APPLICATION);
  assert.equal(rows[3].label, 'Vergi numarası (yazılan)');
  assert.equal(c.documentCheckRows({ documentType: 'Yetki belgesi' }).some(r => r.key === 'place'), false);
});

test('w1 (6): approval waits for every tick, reject reasons are long enough', () => {
  const rows = c.documentCheckRows({ organizationName: 'A', documentType: 'B' });
  assert.equal(c.firstUntickedRow(rows, new Set(['title'])).key, 'legal');
  assert.equal(c.firstUntickedRow(rows, new Set(rows.map(r => r.key))), null);
  for (const p of c.DOCUMENT_REJECT_PRESETS) assert.ok(p.length >= 5 && p.length <= 500);
});
