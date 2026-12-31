import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/i18n.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const { languageToSend } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

test('DECISIONS-3112 9.3: the account choice is never overwritten, a device choice fills an empty account', () => {
  assert.equal(languageToSend(null, 'en'), 'en');
  assert.equal(languageToSend('', 'tr'), 'tr');
  assert.equal(languageToSend('tr', 'en'), null);
  assert.equal(languageToSend('en', 'tr'), null);
  assert.equal(languageToSend(null, null), null); // no stored choice = device default, never sent
  assert.equal(languageToSend(null, 'de'), null);
});
