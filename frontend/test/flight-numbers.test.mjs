import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function load() {
  const source = await readFile(new URL('../src/lib/flight-numbers.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

test('a connecting flight names every flight number and the stop', async () => {
  const { flightNumbersText } = await load();
  assert.equal(flightNumbersText({ flightNumber: 'PC2685', segments: [{ flightNumber: 'PC2685', arrivalAirport: 'SAW' }, { flightNumber: 'PC2014', arrivalAirport: 'AYT' }] }), 'PC2685 + PC2014, SAW aktarmalı');
  assert.equal(flightNumbersText({ flightNumber: 'TK1', segments: [{ flightNumber: 'TK1', arrivalAirport: 'IST' }, { flightNumber: 'TK2', arrivalAirport: 'ESB' }, { flightNumber: 'TK3', arrivalAirport: 'ADB' }] }), 'TK1 + TK2 + TK3, IST, ESB aktarmalı');
  assert.equal(flightNumbersText({ flightNumber: 'PC2685', segments: [{ flightNumber: 'PC2685', arrivalAirport: 'AYT' }] }), 'PC2685');
  assert.equal(flightNumbersText({ flightNumber: 'PC2685', segments: null }), 'PC2685');
});
