import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const apiStub = 'const api = { get: async () => ({}), put: async () => ({}), del: async () => ({}) };\n';
const source = (await readFile(new URL('../src/lib/favourites.ts', import.meta.url), 'utf8')).replace(/import \{[^}]+\} from '\.\/api';\n?/, '');
const { outputText } = ts.transpileModule(apiStub + source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const m = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

test('heart label names the action', () => {
  assert.equal(m.favouriteLabel(false), 'Favorilere ekle');
  assert.equal(m.favouriteLabel(true), 'Favorilerden cikar');
});

test('withFavourite adds once at the front and removes, input untouched', () => {
  const ids = ['a', 'b'];
  assert.deepEqual(m.withFavourite(ids, 'c', true), ['c', 'a', 'b']);
  assert.deepEqual(m.withFavourite(ids, 'b', true), ['b', 'a']);
  assert.deepEqual(m.withFavourite(ids, 'a', false), ['b']);
  assert.deepEqual(m.withFavourite(ids, 'x', false), ['a', 'b']);
  assert.deepEqual(ids, ['a', 'b']);
});

test('favouriteHotels keeps favourite order and skips unknown hotels', () => {
  const favs = [{ hotelId: 'h2', createdAt: 't' }, { hotelId: 'gone', createdAt: 't' }, { hotelId: 'h1', createdAt: 't' }];
  const out = m.favouriteHotels(favs, [{ id: 'h1' }, { id: 'h2' }, null]);
  assert.deepEqual(out.map(h => h.id), ['h2', 'h1']);
  assert.deepEqual(m.favouriteHotels([], [{ id: 'h1' }]), []);
});

test('pending favourite is taken exactly once', () => {
  const data = new Map();
  const store = { getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), removeItem: k => data.delete(k) };
  assert.equal(m.takePendingFavourite(store), null);
  m.rememberPendingFavourite(store, 'h9');
  assert.equal(m.takePendingFavourite(store), 'h9');
  assert.equal(m.takePendingFavourite(store), null);
});
