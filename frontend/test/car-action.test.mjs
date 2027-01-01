import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

test('car buttons and the rent question name the car and the company', async () => {
  const source = await readFile(new URL('../src/lib/car-action.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  const m = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
  const name = m.carActionName('Renault Clio veya benzeri', 'Lacivert Rent');
  assert.equal(m.rentButtonLabel(name), 'Kirala: Renault Clio veya benzeri, Lacivert Rent');
  assert.equal(m.addCarToCartLabel(m.carActionName('Fiat Egea', null)), 'Sepete ekle: Fiat Egea');
  assert.equal(m.rentConfirmText(name, '31.01.2027 12:00', '10.02.2027 10:00', '₺12.000,00'),
    'Renault Clio veya benzeri, Lacivert Rent kiralansın mı? Alış 31.01.2027 12:00, teslim 10.02.2027 10:00, toplam ₺12.000,00.');
});
