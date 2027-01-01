import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const src = await readFile(new URL('../src/lib/form-gates.ts', import.meta.url), 'utf8');
const m = await import(`data:text/javascript;base64,${Buffer.from(ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText).toString('base64')}`);
const splitSrc = await readFile(new URL('../src/lib/split.ts', import.meta.url), 'utf8');
const isValidConsentCode = (code) => /^\d{6}$/.test(code.trim());
assert.ok(splitSrc.includes('return /^\\d{6}$/.test(code.trim());'), 'split.ts rule changed: update form-gates');

test('hog 01.01: split code gate speaks whenever the code is not valid', () => {
  for (const code of ['', '1', '12345', '123456', ' 123456 ', '12345a', '1234567']) {
    assert.equal(m.splitCodeGap(code) === null, isValidConsentCode(code), code);
  }
});

test('hog 01.01: cart gate speaks whenever the old disabled condition held', () => {
  for (const mixed of [false, true]) for (const identitiesOk of [false, true]) for (const reason of [null, 'Otel: kimlik bilgileri.']) {
    const gap = m.cartGap({ mixed, identitiesOk, identityReason: reason });
    assert.equal(gap === null, !mixed && identitiesOk);
  }
});
