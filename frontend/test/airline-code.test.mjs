import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

test('a logo that cannot load is replaced by the airline code', async () => {
  const source = await readFile(new URL('../src/lib/airline-code.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  const { airlineCodeOf } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
  assert.equal(airlineCodeOf({ flightNumber: 'OS0222', segments: [{ carrierIata: 'lh' }] }), 'LH');
  assert.equal(airlineCodeOf({ flightNumber: 'PC2685', segments: null }), 'PC');
  assert.equal(airlineCodeOf({ flightNumber: '', segments: [] }), null);
});
