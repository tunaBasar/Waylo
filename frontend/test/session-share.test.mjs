import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

// session-share.ts with its './api' import replaced by a storage stub
async function load(store) {
  const source = (await readFile(new URL('../src/lib/session-share.ts', import.meta.url), 'utf8'))
    .replace(/^import .*'\.\/api';$/m, '');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  globalThis.__store = store;
  const stub = `const SESSION_KEYS=['waylo_user','waylo_token','waylo_refresh'];const s=globalThis.__store;
const getSessionItem=k=>s.has(k)?s.get(k):null;const setSessionItem=(k,v)=>s.set(k,v);const sessionArea=()=>({});const saveSession=v=>{for(const k in v)s.set(k,v[k]);};\n`;
  return import(`data:text/javascript;base64,${Buffer.from(stub + outputText).toString('base64')}#${Math.random()}`);
}

test('two tabs refreshing at once: the second sees the new token and spends nothing', async () => {
  const store = new Map([['waylo_refresh', 'r1']]);
  const m = await load(store);
  // a fair browser lock: one holder at a time
  let chain = Promise.resolve();
  const locks = { request: (_n, fn) => { const p = chain.then(fn); chain = p.catch(() => {}); return p; } };
  Object.defineProperty(globalThis, 'navigator', { value: { locks }, configurable: true });
  const spent = [];
  const refresh = async () => { spent.push(store.get('waylo_refresh')); store.set('waylo_refresh', `${store.get('waylo_refresh')}x`); return true; };
  const [a, b] = await Promise.all([m.withRefreshLock('r1', refresh), m.withRefreshLock('r1', refresh)]);
  assert.deepEqual([a, b], [true, true]);
  assert.deepEqual(spent, ['r1']);
});

test('without a lock manager the refresh still runs', async () => {
  const store = new Map([['waylo_refresh', 'r1']]);
  const m = await load(store);
  Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true });
  assert.equal(await m.withRefreshLock('r1', async () => false), false);
});
