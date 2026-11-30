import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const apiStub = 'const api = { get: async () => ({}), put: async () => ({}), del: async () => ({}) };\n';
const source = (await readFile(new URL('../src/lib/favourites.ts', import.meta.url), 'utf8')).replace(/import \{[^}]+\} from '\.\/api';\n?/, '');
const { outputText } = ts.transpileModule(apiStub + source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const m = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

test('favouriteErrorText names the limit for FAVOURITES_LIMIT', () => {
  assert.equal(m.favouriteErrorText('FAVOURITES_LIMIT'), 'En fazla 200 favori otel ekleyebilirsiniz.');
});

test('favouriteErrorText falls back to the generic retry text', () => {
  assert.equal(m.favouriteErrorText(), 'Favori guncellenemedi. Tekrar deneyin.');
  assert.equal(m.favouriteErrorText(null), 'Favori guncellenemedi. Tekrar deneyin.');
  assert.equal(m.favouriteErrorText('SOMETHING_ELSE'), 'Favori guncellenemedi. Tekrar deneyin.');
});
