import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

// z3 01.01.2027: the guide's participant list: age group in words, search by name with Turkish letters.
async function load() {
  const source = await readFile(new URL('../src/lib/participants.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

test('age group: child under 18, adult from 18, nothing without an age', async () => {
  const { ageGroupText } = await load();
  assert.equal(ageGroupText(8), 'Çocuk');
  assert.equal(ageGroupText(17), 'Çocuk');
  assert.equal(ageGroupText(18), 'Yetişkin');
  assert.equal(ageGroupText(null), '');
});

test('search by name ignores case and Turkish accents, every word must match', async () => {
  const { filterByName } = await load();
  const rows = [{ name: 'Şükrü Işık' }, { name: 'Ayşe Yılmaz' }, { name: 'Ali Işıkçı' }];
  assert.deepEqual(filterByName(rows, 'sukru').map(r => r.name), ['Şükrü Işık']);
  assert.deepEqual(filterByName(rows, 'ISIK').map(r => r.name), ['Şükrü Işık', 'Ali Işıkçı']);
  assert.deepEqual(filterByName(rows, 'ali isik').map(r => r.name), ['Ali Işıkçı']);
  assert.equal(filterByName(rows, '  ').length, 3);
});
