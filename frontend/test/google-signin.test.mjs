import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function load() {
  const source = await readFile(new URL('../src/lib/google-signin.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

test('the Google button is hidden without a client id', async () => {
  const { googleButtonVisible, googleClientId } = await load();
  for (const empty of [undefined, null, '', '   ']) assert.equal(googleButtonVisible(empty), false);
  assert.equal(googleClientId('  abc.apps.googleusercontent.com '), 'abc.apps.googleusercontent.com');
  assert.equal(googleButtonVisible('abc.apps.googleusercontent.com'), true);
});

test('the failure text is the Turkish contract text', async () => {
  const { GOOGLE_FAILED_MESSAGE, GOOGLE_BUTTON_TEXT } = await load();
  assert.equal(GOOGLE_FAILED_MESSAGE, 'Google ile giriş yapılamadı. Lütfen tekrar deneyin.');
  assert.equal(GOOGLE_BUTTON_TEXT, 'Google ile devam et');
});
