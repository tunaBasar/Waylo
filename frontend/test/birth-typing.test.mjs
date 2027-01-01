import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const src = await readFile(new URL('../src/lib/birth-typing.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const m = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);

test('i3: dots come while typing digits', () => {
  assert.equal(m.dotBirthText('0105'), '01.05');
  assert.equal(m.dotBirthText('01051990'), '01.05.1990');
  assert.equal(m.dotBirthText('1/5/1990'), '1.5.1990');
});
test('i3: only a real day with a four digit year from 1900 counts', () => {
  assert.equal(m.birthTextToIso('1.5.1990'), '1990-05-01');
  assert.equal(m.birthTextToIso('31.02.1990'), null);
  assert.equal(m.birthTextToIso('01.05.199'), null);
  assert.equal(m.birthTextToIso('01.05.1899'), null);
  assert.equal(m.isoToBirthText('1990-05-01'), '01.05.1990');
});
