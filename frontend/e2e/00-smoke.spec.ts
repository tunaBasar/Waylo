import { createHash } from 'node:crypto';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { API, envValue, psql } from './helpers';

/**
 * Smoke (hog, 01.01.2027): a deploy must never break a main page unseen. Every page once at 412 px; a page fails on a
 * page error, on Next's crash text, on a Material Symbols name drawn as a word, and on horizontal overflow.
 * Data: reads only. The signed-in customer is one fixed smoke account (created once, never buys); the cart item lives
 * in localStorage only. Partner and admin are the seed accounts of .env.
 */

const day = (n: number) => { const d = new Date(Date.now() + n * 86_400_000); return d.toISOString().slice(0, 10); };

async function get<T>(path: string): Promise<T> {
  const r = await fetch(API + path);
  const b = await r.json() as { data?: T };
  return (b.data ?? b) as T;
}

async function session(email: string, password: string): Promise<{ token: string; refreshToken: string; user: Record<string, unknown> } | null> {
  const r = await fetch(API + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, rememberMe: true }) });
  if (r.status >= 300) return null;
  const b = await r.json() as { data?: Record<string, unknown> } & Record<string, unknown>;
  const d = (b.data ?? b) as Record<string, unknown>;
  return { token: String(d.token ?? d.accessToken), refreshToken: String(d.refreshToken), user: { id: d.userId, email: d.email, firstName: d.firstName, lastName: d.lastName, role: d.role, emailVerified: true } };
}

/** The one smoke customer: password derived from a local secret, registered and verified the first time only. */
async function smokeCustomer() {
  const email = 'smoke-musteri@waylo.test';
  const password = 'Smk1' + createHash('sha256').update(envValue('POSTGRES_PASSWORD') + '|smoke').digest('base64url').slice(0, 20);
  let s = await session(email, password);
  if (!s) {
    await fetch(API + '/api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ firstName: 'Smoke', lastName: 'Test', email, password }) });
    psql('auth_db', `UPDATE users SET email_verified = true WHERE email = '${email}'`);
    s = await session(email, password);
  }
  if (!s) throw new Error('smoke customer login failed');
  return s;
}

async function signedIn(context: BrowserContext, s: NonNullable<Awaited<ReturnType<typeof session>>>, cart?: unknown[]) {
  await context.addInitScript(([tok, ref, user, cartValue]) => {
    localStorage.setItem('waylo_token', tok);
    localStorage.setItem('waylo_refresh', ref);
    localStorage.setItem('waylo_user', user);
    if (cartValue) localStorage.setItem(`waylo_cart.${JSON.parse(user).id}`, cartValue);
  }, [s.token, s.refreshToken, JSON.stringify(s.user), cart ? JSON.stringify(cart) : ''] as const);
}

/** Opens a page and checks it; `ready` waits for the content that proves the page works. */
async function check(page: Page, path: string, ready?: (p: Page) => Promise<void>) {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(path);
  await expect(page.locator('body')).not.toContainText(/Application error|Unhandled Runtime Error|Internal Server Error|This page could not be found/);
  if (ready) await ready(page);
  await page.waitForLoadState('load');
  const raw = async () => page.evaluate(async () => {
    await document.fonts.ready;
    const out: string[] = [];
    document.querySelectorAll('.material-symbols-outlined').forEach(el => {
      const box = el.getBoundingClientRect();
      const text = (el.textContent || '').trim();
      if ((box.width === 0 && box.height === 0) || text.length <= 2) return;
      const range = document.createRange();
      range.selectNodeContents(el);
      if (range.getBoundingClientRect().width > (parseFloat(getComputedStyle(el).fontSize) || 24) * 1.8) out.push(text);
    });
    return out;
  });
  await expect.poll(raw, { message: `${path}: icon names drawn as words`, timeout: 6_000 }).toEqual([]);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, `${path}: horizontal overflow at 412 px`).toBeLessThanOrEqual(1);
  expect(errors, `${path}: page errors`).toEqual([]);
}

const cartItem = {
  id: 'smoke-1', vertical: 'CAR', label: 'Smoke test aracı, 1 gün', amount: 1500, currency: 'TRY', expiresAt: null,
  request: { pickupBranchId: '00000000-0000-0000-0000-000000000000', returnBranchId: '00000000-0000-0000-0000-000000000000',
    category: 'ECONOMY', transmission: 'MANUAL', pickupAt: `${day(30)}T10:00:00`, returnAt: `${day(31)}T10:00:00`, driverAge: 30 },
};

const heading = (p: Page) => expect(p.locator('h1').first()).toBeVisible();

test.describe('public', () => {
  test('home', ({ page }) => check(page, '/', heading));
  test('hotels', ({ page }) => check(page, '/hotels'));
  test('one hotel', async ({ page }) => {
    const hotels = await get<{ id: string }[]>('/api/hotels/search?city=%C4%B0stanbul');
    await check(page, `/hotels/${hotels[0].id}`, heading);
  });
  test('flights with a result', async ({ page }) => {
    await check(page, `/flights?from=IST&to=ESB&date=${day(3)}`, p => expect(p.getByRole('link', { name: /^Seç: / }).first()).toBeVisible({ timeout: 20_000 }));
  });
  test('bus with a result', async ({ page }) => {
    let date = day(1);
    for (let d = 1; d < 8; d++) {
      const trips = await get<unknown[]>(`/api/bus-trips?fromCity=%C4%B0stanbul&toCity=Ankara&date=${day(d)}`);
      if (Array.isArray(trips) && trips.length) { date = day(d); break; }
    }
    await check(page, `/bus?from=${encodeURIComponent('İstanbul')}&to=Ankara&date=${date}`, p => expect(p.getByRole('button', { name: 'Koltuk seç' }).first()).toBeVisible({ timeout: 20_000 }));
  });
  test('vehicles', ({ page }) => check(page, '/vehicles'));
  test('tours', ({ page }) => check(page, '/turlar'));
  test('one tour', async ({ page }) => {
    const tours = await get<{ items: { id: string }[] }>('/api/tours?size=1');
    await check(page, `/turlar/${tours.items[0].id}`, heading);
  });
  test('cart signed out', ({ page }) => check(page, '/cart'));
  test('login', ({ page }) => check(page, '/login', heading));
  test('isletme', ({ page }) => check(page, '/isletme', heading));
});

test.describe('signed in', () => {
  test('cart with an item', async ({ context }) => {
    await signedIn(context, await smokeCustomer(), [cartItem]);
    const page = await context.newPage();
    await check(page, '/cart', p => expect(p.getByText(/Smoke test aracı/).first()).toBeVisible());
  });
  test('orders', async ({ context }) => {
    await signedIn(context, await smokeCustomer());
    await check(await context.newPage(), '/orders', heading);
  });
  test('partner start', async ({ context }) => {
    const s = await session('seed-otel-gumuscinar@waylo.test', envValue('SEED_HOTEL_NETWORK_PASSWORD'));
    if (!s) throw new Error('seed hotel partner login failed');
    await signedIn(context, s);
    await check(await context.newPage(), '/partner', p => expect(p).toHaveURL(/\/partner/));
  });
  test('admin start', async ({ context }) => {
    const s = await session(envValue('WAYLO_BOOTSTRAP_ADMIN_EMAIL'), envValue('WAYLO_BOOTSTRAP_ADMIN_PASSWORD'));
    if (!s) throw new Error('admin login failed');
    await signedIn(context, s);
    await check(await context.newPage(), '/admin', p => expect(p).toHaveURL(/\/admin/));
  });
});
