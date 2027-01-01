import { expect, test } from '@playwright/test';

/**
 * D73 + persona i2: a session without "Beni hatırla" (sessionStorage) reaches a new tab of the same browser over the
 * BroadcastChannel, and a sign-out reaches every tab. Browser only: every API call is answered here, no stack needed.
 */
const USER = { id: 'u-tabs', firstName: 'Ayşe', lastName: 'Sekme', email: 'sekme@example.com', role: 'CUSTOMER', emailVerified: true };

test('a new tab takes the session of the open tab, a sign-out reaches both', async ({ context }) => {
  await context.route('**/api/**', route => route.fulfill({ json: { success: true, data: [], message: null, timestamp: '' } }));
  const first = await context.newPage();
  await first.goto('/');
  await first.evaluate(u => {
    sessionStorage.setItem('waylo_user', JSON.stringify(u));
    sessionStorage.setItem('waylo_token', 'access-1');
    sessionStorage.setItem('waylo_refresh', 'refresh-1');
  }, USER);
  await first.reload();
  await first.waitForLoadState('networkidle');

  // the new tab opens a signed-in page straight away (the contract link, a mail link)
  const second = await context.newPage();
  await second.goto('/orders');
  await expect.poll(() => second.evaluate(() => sessionStorage.getItem('waylo_token'))).toBe('access-1');
  await second.waitForTimeout(800);
  expect(new URL(second.url()).pathname).toBe('/orders');
  expect(await second.evaluate(() => localStorage.getItem('waylo_token'))).toBeNull(); // D73: nothing outlives the browser

  // new tokens of one tab reach the other (no tab keeps a spent refresh token)
  await first.evaluate(() => { const c = new BroadcastChannel('waylo-session'); c.postMessage({ type: 'tokens', oldRefresh: 'refresh-1', token: 'access-2', refresh: 'refresh-2' }); c.close(); });
  await expect.poll(() => second.evaluate(() => sessionStorage.getItem('waylo_refresh'))).toBe('refresh-2');

  // a sign-out in one tab signs the other out too
  await first.evaluate(() => { const c = new BroadcastChannel('waylo-session'); c.postMessage({ type: 'logout', userId: 'u-tabs' }); c.close(); });
  await expect.poll(() => second.evaluate(() => sessionStorage.getItem('waylo_token'))).toBeNull();
  await expect(second).toHaveURL(/\/login/);
});

test('without an open tab the new tab goes to the login after the short wait', async ({ context }) => {
  await context.route('**/api/**', route => route.fulfill({ json: { success: true, data: [], message: null, timestamp: '' } }));
  const page = await context.newPage();
  await page.goto('/orders');
  await expect(page).toHaveURL(/\/login/);
});

test('two accounts in two tabs: the customer signs out, the admin stays and keeps his refreshed pair', async ({ context }) => {
  await context.route('**/api/**', route => route.fulfill({ json: { success: true, data: [], message: null, timestamp: '' } }));
  const put = ({ u, a, r }: { u: object; a: string; r: string }) => { sessionStorage.setItem('waylo_user', JSON.stringify(u)); sessionStorage.setItem('waylo_token', a); sessionStorage.setItem('waylo_refresh', r); };
  const admin = await context.newPage();
  await admin.goto('/');
  await admin.evaluate(put, { u: { ...USER, id: 'u-admin', role: 'ADMIN' }, a: 'adm-a1', r: 'adm-r1' });
  await admin.reload();
  const customer = await context.newPage();
  await customer.goto('/');
  await customer.evaluate(put, { u: USER, a: 'cus-a1', r: 'cus-r1' });
  await customer.reload();
  await admin.waitForLoadState('networkidle');
  await customer.waitForLoadState('networkidle');

  // the admin refreshes: his new pair names his old refresh token, the customer's tab does not take it
  await admin.evaluate(() => { const c = new BroadcastChannel('waylo-session'); c.postMessage({ type: 'tokens', oldRefresh: 'adm-r1', token: 'adm-a2', refresh: 'adm-r2' }); c.close(); });
  await customer.waitForTimeout(300);
  expect(await customer.evaluate(() => sessionStorage.getItem('waylo_refresh'))).toBe('cus-r1');

  // the customer signs out: the admin's tab stays signed in
  await customer.evaluate(() => { const c = new BroadcastChannel('waylo-session'); c.postMessage({ type: 'logout', userId: 'u-tabs' }); c.close(); });
  await admin.waitForTimeout(300);
  expect(await admin.evaluate(() => sessionStorage.getItem('waylo_token'))).toBe('adm-a2');
  expect(await admin.evaluate(() => JSON.parse(sessionStorage.getItem('waylo_user') ?? '{}').id)).toBe('u-admin');
});
