import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

// One browser tab = one instance of session-share.ts with its own storage; './api' is replaced by a stub over `store`.
let seq = 0;
async function tab(store) {
  const source = (await readFile(new URL('../src/lib/session-share.ts', import.meta.url), 'utf8'))
    .replace(/^import .*'\.\/api';$/m, '')
    .replace('globalThis.sessionStorage', '__tab');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  const key = `__store${seq++}`;
  globalThis[key] = store;
  const stub = `const s=globalThis['${key}'];const SESSION_KEYS=['waylo_user','waylo_token','waylo_refresh'];
const getSessionItem=k=>s.has(k)?s.get(k):null;const setSessionItem=(k,v)=>s.set(k,v);
const saveSession=v=>{for(const k of SESSION_KEYS)s.delete(k);for(const k in v)s.set(k,v[k]);};
const __tab={getItem:k=>s.has(k)?s.get(k):null,setItem:(k,v)=>s.set(k,v),removeItem:k=>s.delete(k)};\n`;
  return import(`data:text/javascript;base64,${Buffer.from(stub + outputText).toString('base64')}#${seq}`);
}

// A same-origin BroadcastChannel: every other open instance of the name gets the message, asynchronously.
const open = new Set();
class FakeChannel {
  constructor(name) { this.name = name; this.onmessage = null; open.add(this); }
  postMessage(data) {
    const copy = structuredClone(data);
    for (const c of open) if (c !== this && c.name === this.name) setTimeout(() => c.onmessage?.({ data: copy }), 1);
  }
  close() { open.delete(this); }
}
globalThis.BroadcastChannel = FakeChannel;
const wait = ms => new Promise(r => setTimeout(r, ms));
const session = (id, n) => new Map([['waylo_user', JSON.stringify({ id })], ['waylo_token', `a-${id}-${n}`], ['waylo_refresh', `r-${id}-${n}`]]);

test('two accounts: a new pair reaches only the tab of that session', async () => {
  const admin = session('admin', 1), customer = session('cust', 1);
  const A = await tab(admin), B = await tab(customer);
  const stopA = A.listenToOtherTabs({ logout: () => {} }), stopB = B.listenToOtherTabs({ logout: () => {} });
  const twin = session('admin', 1); const A2 = await tab(twin); const stopA2 = A2.listenToOtherTabs({ logout: () => {} });
  A.announceTokens('r-admin-1', 'a-admin-2', 'r-admin-2');
  await wait(10);
  assert.equal(customer.get('waylo_refresh'), 'r-cust-1'); // the customer keeps his own pair
  assert.equal(twin.get('waylo_refresh'), 'r-admin-2'); // the admin's other tab follows
  stopA(); stopB(); stopA2();
});

test('two accounts: a sign-out reaches only the tabs of the same user and sticks on reload', async () => {
  const admin = session('admin', 1), customer = session('cust', 1), customer2 = session('cust', 1);
  const A = await tab(admin), B = await tab(customer), B2 = await tab(customer2);
  let outA = 0, outB2 = 0;
  const stops = [A.listenToOtherTabs({ logout: () => { outA += 1; } }), B.listenToOtherTabs({ logout: () => {} }),
    B2.listenToOtherTabs({ logout: () => { outB2 += 1; } })];
  B.announceLogout('cust');
  await wait(10);
  assert.equal(outA, 0);
  assert.equal(outB2, 1);
  assert.equal(B2.signedOutOnPurpose(), true);
  // F5 in the signed-out tab: it does not take the admin's session by asking
  for (const k of ['waylo_user', 'waylo_token', 'waylo_refresh']) customer2.delete(k);
  assert.equal(await B2.askOpenTabs(80, 20), null);
  assert.equal(customer2.get('waylo_token'), undefined);
  stops.forEach(s => s());
});

test('a new tab takes the session of the tab that was active last', async () => {
  const admin = session('admin', 1), customer = session('cust', 1), fresh = new Map();
  const A = await tab(admin), B = await tab(customer), N = await tab(fresh);
  A.markActive(1000); B.markActive(2000);
  const stops = [A.listenToOtherTabs({ logout: () => {} }), B.listenToOtherTabs({ logout: () => {} })];
  const got = await N.askOpenTabs(200, 30);
  assert.equal(JSON.parse(got.waylo_user).id, 'cust');
  assert.equal(fresh.get('waylo_token'), 'a-cust-1');
  stops.forEach(s => s());
});

test('an own login that lands while the answers are on the way is kept', async () => {
  const admin = session('admin', 1), fresh = new Map();
  const A = await tab(admin), N = await tab(fresh);
  const stop = A.listenToOtherTabs({ logout: () => {} });
  const asking = N.askOpenTabs(200, 40);
  await wait(5);
  fresh.set('waylo_user', JSON.stringify({ id: 'cust' })); fresh.set('waylo_token', 'own'); fresh.set('waylo_refresh', 'own-r');
  assert.equal(await asking, null);
  assert.equal(fresh.get('waylo_token'), 'own');
  stop();
});

test('refresh lock: the waiting tab of the same session spends nothing, another account still refreshes', async () => {
  const store = new Map([['waylo_refresh', 'r1']]);
  const m = await tab(store);
  let chain = Promise.resolve();
  const locks = { request: (_n, fn) => { const p = chain.then(fn); chain = p.catch(() => {}); return p; } };
  Object.defineProperty(globalThis, 'navigator', { value: { locks }, configurable: true });
  const spent = [];
  const refresh = async () => { spent.push(store.get('waylo_refresh')); store.set('waylo_refresh', `${store.get('waylo_refresh')}x`); return true; };
  assert.deepEqual(await Promise.all([m.withRefreshLock('r1', refresh), m.withRefreshLock('r1', refresh)]), [true, true]);
  assert.deepEqual(spent, ['r1']);
  // another account in another tab: its own token did not change, so it refreshes itself
  const other = new Map([['waylo_refresh', 'o1']]);
  const o = await tab(other);
  let ran = 0;
  assert.equal(await o.withRefreshLock('o1', async () => { ran += 1; return true; }), true);
  assert.equal(ran, 1);
  Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true });
  assert.equal(await m.withRefreshLock('r1x', async () => false), false);
});
