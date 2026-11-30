import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const apiStub = 'const api = { get: async () => ({}), put: async () => ({}), del: async () => ({}) };\n';
const source = (await readFile(new URL('../src/lib/favourites.ts', import.meta.url), 'utf8')).replace(/import \{[^}]+\} from '\.\/api';\n?/, '');
const { outputText } = ts.transpileModule(apiStub + source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const m = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

const deferred = () => {
  let resolve; let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
};

test('settled() resolves at once when nothing is in flight', async () => {
  const t = m.createInflightTracker();
  await t.settled();
  assert.equal(t.size, 0);
});

test('settled() waits for a tracked write and track() returns the same promise', async () => {
  const t = m.createInflightTracker();
  const d = deferred();
  assert.equal(t.track(d.promise), d.promise);
  assert.equal(t.size, 1);
  let released = false;
  const waiter = t.settled().then(() => { released = true; });
  await new Promise(r => setTimeout(r, 5));
  assert.equal(released, false);
  d.resolve('ok');
  await waiter;
  assert.equal(released, true);
  assert.equal(t.size, 0);
});

test('a failed write also releases the waiter and is forgotten', async () => {
  const t = m.createInflightTracker();
  const d = deferred();
  const tracked = t.track(d.promise);
  const waiter = t.settled();
  d.reject(new Error('boom'));
  await assert.rejects(tracked, /boom/);
  await waiter;
  assert.equal(t.size, 0);
});

test('settled() waits for every write registered before the call', async () => {
  const t = m.createInflightTracker();
  const a = deferred();
  const b = deferred();
  t.track(a.promise);
  t.track(b.promise);
  let released = false;
  const waiter = t.settled().then(() => { released = true; });
  a.resolve();
  await new Promise(r => setTimeout(r, 5));
  assert.equal(released, false);
  b.resolve();
  await waiter;
  assert.equal(released, true);
});
