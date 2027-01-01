import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const src = await readFile(new URL('../src/lib/bus-access.ts', import.meta.url), 'utf8');
const m = await import(`data:text/javascript;base64,${Buffer.from(ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText).toString('base64')}`);

test('y2: the company statement, or nothing when it stated neither', () => {
  assert.equal(m.accessLine({ wheelchairSpace: 'YES', rampOrLift: 'NO' }), 'Tekerlekli sandalye yeri: var · Rampa ya da lift: yok');
  assert.equal(m.accessLine({ wheelchairSpace: 'YES' }), 'Tekerlekli sandalye yeri: var · Rampa ya da lift: belirtilmedi');
  assert.equal(m.accessLine({}), null);
  assert.equal(m.hasWheelchairSpace({ wheelchairSpace: 'YES' }), true);
  assert.equal(m.hasWheelchairSpace({ wheelchairSpace: null }), false);
});
