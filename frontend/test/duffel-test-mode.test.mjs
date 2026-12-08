import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/flight-duffel.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const h = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

test('test mode badge replaces the test airline badge, never both', () => {
  assert.equal(h.testBadgeText({ testMode: true }), 'Test modu: gerçek bilet kesilmez');
  assert.equal(h.testBadgeText({ testMode: true, testAirline: true }), 'Test modu: gerçek bilet kesilmez');
  assert.equal(h.testBadgeText({ testMode: false, testAirline: true }), 'Test havayolu');
  assert.equal(h.testBadgeText({ testAirline: true }), 'Test havayolu');
  assert.equal(h.testBadgeText({ testMode: null, testAirline: null }), null);
  assert.equal(h.testBadgeText({}), null);
});
