import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

// D73 "Beni hatırla": session in localStorage when remembered, sessionStorage otherwise; refresh and logout
// use the storage that holds the session; a new login never leaves the other storage filled.
let sequence = 0;
async function transport() {
  const source = await readFile(new URL('../src/lib/api.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}#${sequence++}`);
}

const fakeStorage = (map) => ({
  getItem: k => map.get(k) ?? null,
  setItem: (k, v) => map.set(k, String(v)),
  removeItem: k => map.delete(k),
});

async function withStorages(run) {
  const originals = { fetch: globalThis.fetch, window: globalThis.window, localStorage: globalThis.localStorage, sessionStorage: globalThis.sessionStorage };
  const local = new Map();
  const session = new Map();
  globalThis.localStorage = fakeStorage(local);
  globalThis.sessionStorage = fakeStorage(session);
  globalThis.window = { location: { href: '' } };
  try { await run(await transport(), local, session); }
  finally {
    for (const [key, value] of Object.entries(originals)) {
      if (value === undefined) delete globalThis[key];
      else globalThis[key] = value;
    }
  }
}

const values = (t, r) => ({ waylo_user: '{"id":"u1"}', waylo_token: t, waylo_refresh: r });
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

test('remembered login goes to localStorage only', async () => {
  await withStorages(async ({ saveSession, getSessionItem }, local, session) => {
    saveSession(values('a', 'r'), true);
    assert.equal(local.get('waylo_token'), 'a');
    assert.equal(session.size, 0);
    assert.equal(getSessionItem('waylo_refresh'), 'r');
  });
});

test('not remembered login goes to sessionStorage only', async () => {
  await withStorages(async ({ saveSession, getSessionItem }, local, session) => {
    saveSession(values('a', 'r'), false);
    assert.equal(session.get('waylo_token'), 'a');
    assert.equal(local.size, 0);
    assert.equal(getSessionItem('waylo_token'), 'a');
  });
});

test('switching accounts clears the other storage', async () => {
  await withStorages(async ({ saveSession }, local, session) => {
    saveSession(values('a', 'r'), true);
    saveSession(values('b', 's'), false);
    assert.equal(local.has('waylo_token'), false);
    assert.equal(local.has('waylo_user'), false);
    assert.equal(session.get('waylo_token'), 'b');
    saveSession(values('c', 't'), true);
    assert.equal(session.size, 0);
    assert.equal(local.get('waylo_token'), 'c');
  });
});

test('refresh reads and writes the sessionStorage session', async () => {
  await withStorages(async ({ saveSession, api }, local, session) => {
    saveSession(values('old', 'old-refresh'), false);
    let call = 0;
    globalThis.fetch = async (url, options) => {
      call++;
      if (url.endsWith('/api/auth/refresh')) {
        assert.deepEqual(JSON.parse(options.body), { refreshToken: 'old-refresh' });
        return json({ success: true, data: { token: 'new', refreshToken: 'new-refresh' } });
      }
      if (options.headers.Authorization === 'Bearer old') return json({ success: false }, 401);
      assert.equal(options.headers.Authorization, 'Bearer new');
      return json({ success: true, data: 1 });
    };
    assert.equal((await api.get('/api/example')).data, 1);
    assert.equal(call, 3);
    assert.equal(session.get('waylo_token'), 'new');
    assert.equal(session.get('waylo_refresh'), 'new-refresh');
    assert.equal(local.size, 0);
  });
});

test('failed refresh clears both storages', async () => {
  await withStorages(async ({ saveSession, api }, local, session) => {
    saveSession(values('old', 'old-refresh'), false);
    local.set('waylo_token', 'stale');
    globalThis.fetch = async () => json({ success: false }, 401);
    await assert.rejects(api.get('/api/example'));
    assert.equal(session.size, 0);
    assert.equal(local.has('waylo_token'), false);
  });
});

test('clearSession (logout) empties both storages', async () => {
  await withStorages(async ({ saveSession, clearSession }, local, session) => {
    saveSession(values('a', 'r'), false);
    local.set('waylo_refresh', 'leftover');
    clearSession();
    assert.equal(local.size, 0);
    assert.equal(session.size, 0);
  });
});
