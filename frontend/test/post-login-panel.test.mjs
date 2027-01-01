import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

// z1-z3 01.01.2027: staff and owners land on /partner after sign-in, an explicit next always wins.
const src = await readFile(new URL('../src/lib/post-login-panel.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const m = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);
const answer = (data, ok = true, orders = []) => {
  globalThis.fetch = async url => (String(url).endsWith('/api/orders') ? { ok: true, json: async () => ({ data: orders }) } : { ok, json: async () => ({ data }) });
};

test('active membership without next lands on the panel', async () => {
  answer([{ status: 'ACTIVE' }]);
  assert.equal(await m.panelLanding('', 't', 'USER', null, '/'), '/partner');
});
test('next, admin, revoked only and a failed call keep the normal landing', async () => {
  answer([{ status: 'ACTIVE' }]);
  assert.equal(await m.panelLanding('', 't', 'USER', '/orders/1', '/orders/1'), '/orders/1');
  assert.equal(await m.panelLanding('', 't', 'ADMIN', null, '/admin'), '/admin');
  answer([{ status: 'REVOKED' }]);
  assert.equal(await m.panelLanding('', 't', 'USER', null, '/'), '/');
  answer(null, false);
  assert.equal(await m.panelLanding('', 't', 'USER', null, '/'), '/');
  globalThis.fetch = async () => { throw new Error('down'); };
  assert.equal(await m.panelLanding('', 't', 'USER', null, '/'), '/');
});

test('z3 #7: a work account that also has customer orders keeps the customer home', async () => {
  answer([{ status: 'ACTIVE' }], true, [{ id: 'o1' }]);
  assert.equal(await m.panelLanding('', 't', 'USER', null, '/'), '/');
  answer([{ status: 'ACTIVE' }], true, []);
  assert.equal(await m.panelLanding('', 't', 'USER', null, '/'), '/partner');
});
