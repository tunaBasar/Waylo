import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/auth-session.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const { INITIAL_SESSION, readStoredSession } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

const storage = (items) => ({ getItem: (k) => (k in items ? items[k] : null) });
const user = { id: 'u1', firstName: 'Ada', lastName: 'Yilmaz', email: 'a@b.c', role: 'CUSTOMER', emailVerified: true };

test('initial session equals the server render: guest, loading (F78)', () => {
  assert.deepEqual(INITIAL_SESSION, { user: null, token: null, loading: true });
});

test('readStoredSession returns the stored member and token, loading done', () => {
  assert.deepEqual(readStoredSession(storage({ waylo_user: JSON.stringify(user), waylo_token: 't' })), { user, token: 't', loading: false });
});

test('readStoredSession: missing, broken or non-object user is a guest', () => {
  assert.deepEqual(readStoredSession(storage({})), { user: null, token: null, loading: false });
  assert.equal(readStoredSession(storage({ waylo_user: '{oops' })).user, null);
  assert.equal(readStoredSession(storage({ waylo_user: '"x"' })).user, null);
  assert.equal(readStoredSession(storage({ waylo_user: 'null' })).user, null);
});

test('readStoredSession: no storage or throwing storage ends loading as guest', () => {
  assert.deepEqual(readStoredSession(null), { user: null, token: null, loading: false });
  const throwing = { getItem: () => { throw new Error('denied'); } };
  assert.deepEqual(readStoredSession(throwing), { user: null, token: null, loading: false });
});
