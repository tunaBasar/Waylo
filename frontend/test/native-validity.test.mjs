import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const src = await readFile(new URL('../src/lib/native-validity.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const m = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
const ok = { valid: true };
const missing = { valid: false, valueMissing: true };

test('z6: first invalid field gets our Turkish message and the focus', () => {
  let focused = null;
  const f = (name, validity, type) => ({ validity, type, focus: () => { focused = name; } });
  const form = { elements: [f('first', ok), f('email', { valid: false, typeMismatch: true }, 'email'), f('pass', missing)] };
  assert.equal(m.firstInvalid(form), 'Geçerli bir e-posta adresi yazın.');
  assert.equal(focused, 'email');
  assert.equal(m.firstInvalid({ elements: [f('a', missing)] }), 'Bu alanı doldurun.');
  assert.equal(m.firstInvalid({ elements: [f('a', ok), { nodeName: 'BUTTON' }] }), null);
});

test('z6: customer forms never rely on the browser bubble', async () => {
  for (const p of ['../src/app/register/page.tsx', '../src/app/login/page.tsx']) {
    const page = await readFile(new URL(p, import.meta.url), 'utf8');
    assert.match(page, /noValidate/, p);
    assert.match(page, /firstInvalid\(/, p);
  }
});

test('z6: after the closing a page, not a silent login', async () => {
  const page = await readFile(new URL('../src/app/(customer)/settings/page.tsx', import.meta.url), 'utf8');
  assert.match(page, /\/hesap-kapatildi/);
  const lib = await readFile(new URL('../src/lib/account-closing.ts', import.meta.url), 'utf8');
  assert.match(lib, /madde 11 ile tanınır; madde 13 gereği/);
  assert.doesNotMatch(lib, /Yolda olan bir iadeniz/);
});
