import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

// surface.ts has no imports, so it compiles standalone.
const source = await readFile(new URL('../src/lib/surface.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const m = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

test('admin guard: only ADMIN may enter /admin', () => {
  assert.equal(m.guardRedirect('/admin', 'ADMIN'), null);
  assert.equal(m.guardRedirect('/admin/flights', 'ADMIN'), null);
  assert.deepEqual(m.guardRedirect('/admin', 'USER'), { to: '/' });
  assert.deepEqual(m.guardRedirect('/admin/users', 'USER'), { to: '/' });
  assert.equal(m.surfaceOf('/administrator'), 'customer');
});

test('partner guard: needs a membership, never for ADMIN', () => {
  assert.equal(m.guardRedirect('/partner', 'USER', true), null);
  assert.equal(m.guardRedirect('/partner/calendar', 'USER', null), null);
  assert.equal(m.guardRedirect('/partner', 'USER', false), null);
  assert.deepEqual(m.guardRedirect('/partner/orders', 'USER', false), { to: '/', notice: m.PARTNER_REQUIRED_MESSAGE });
  assert.deepEqual(m.guardRedirect('/partner/room-types', 'USER', false), { to: '/', notice: m.PARTNER_REQUIRED_MESSAGE });
  assert.deepEqual(m.guardRedirect('/partner', 'ADMIN', true), { to: '/admin' });
});

test('customer guard: ADMIN is sent to /admin, purchase pages carry the message', () => {
  for (const p of ['/hotels/abc', '/quotes/q1', '/vehicles', '/flights/offer', '/orders', '/rentals']) {
    assert.deepEqual(m.guardRedirect(p, 'ADMIN'), { to: '/admin', notice: m.ADMIN_PURCHASE_MESSAGE }, p);
  }
  assert.deepEqual(m.guardRedirect('/', 'ADMIN'), { to: '/admin' });
  assert.deepEqual(m.guardRedirect('/hotels', 'ADMIN'), { to: '/admin' });
  assert.equal(m.guardRedirect('/profile', 'ADMIN'), null);
  for (const p of ['/', '/hotels', '/hotels/abc', '/orders', '/rentals']) assert.equal(m.guardRedirect(p, 'USER'), null, p);
  assert.match(m.ADMIN_PURCHASE_MESSAGE, /satın alma yapılamaz/);
  assert.equal(m.redirectUrl({ to: '/admin', notice: 'a b' }), '/admin?notice=a%20b');
});

test('post-login redirect', () => {
  assert.equal(m.postLoginTarget('ADMIN', null), '/admin');
  assert.equal(m.postLoginTarget('USER', null), '/');
  assert.equal(m.postLoginTarget('USER', '/orders?created=1'), '/orders?created=1');
  assert.equal(m.postLoginTarget('USER', '/partner/calendar'), '/partner/calendar');
  assert.equal(m.postLoginTarget('USER', '/admin/users'), '/');
  assert.equal(m.postLoginTarget('ADMIN', '/admin/flights'), '/admin/flights');
  assert.equal(m.postLoginTarget('ADMIN', '/orders'), '/admin');
  assert.equal(m.postLoginTarget('ADMIN', '/hotels/x'), '/admin');
  assert.equal(m.postLoginTarget('USER', '//evil.com'), '/');
  assert.equal(m.postLoginTarget('USER', 'https://evil.com'), '/');
  assert.equal(m.postLoginTarget('USER', '/login'), '/');
});

test('public browse paths for guests', () => {
  for (const p of ['/', '/hotels', '/hotels/abc', '/flights', '/vehicles', '/bus', '/plan', '/plan/hotel/abc', '/plan/transport', '/plan/car', '/isletme', '/yardim', '/bus/yolcu-aydinlatma', '/ucus/yolcu-aydinlatma', '/yasal', '/yasal/gizlilik', '/yasal/paket-tur']) assert.equal(m.isPublicBrowsePath(p), true, p);
  for (const p of ['/cart', '/orders', '/quotes/1', '/support', '/rentals', '/profile', '/settings', '/flights/offer', '/partner', '/admin', '/hotelsx', '/plans', '/isletme/basvuru', '/planner-not-a-route']) {
    assert.equal(m.isPublicBrowsePath(p), false, p);
  }
});

test('loginUrl keeps path and query', () => {
  assert.equal(m.loginUrl('/'), '/login');
  assert.equal(m.loginUrl('/hotels/1?checkIn=2026-12-01'), '/login?next=%2Fhotels%2F1%3FcheckIn%3D2026-12-01');
});

test('login target never leaves the site, also with a tab or line break in next (sweep 01.01.2027)', () => {
  for (const bad of ['/\t/example.org/phish', '/\n/example.org', '/\r//example.org', '//example.org', '/\\example.org', '/x\u0000y', 'https://example.org']) {
    assert.equal(m.postLoginTarget('USER', bad), '/', JSON.stringify(bad));
  }
  assert.equal(m.postLoginTarget('USER', '/orders?created=1#top'), '/orders?created=1#top');
  assert.equal(m.postLoginTarget('USER', '/%2F/example.org'), '/%2F/example.org'); // stays a path on this site
});
