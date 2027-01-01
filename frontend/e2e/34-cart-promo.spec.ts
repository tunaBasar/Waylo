import { expect, test } from '@playwright/test';
import { loadState, login, signIn } from './helpers';

// i1 (01.01.2027): the promo code is checked when it is typed (usePromoCheck). 5437b61e put the hook behind an early
// return and the cart page stopped rendering on the second render; no spec opened the cart with an item and a code.
const item = (id: string) => ({
  id, vertical: 'CAR', label: 'E2E test aracı, 1 gün', amount: 1500, currency: 'TRY', expiresAt: null,
  request: { pickupBranchId: '00000000-0000-0000-0000-000000000000', returnBranchId: '00000000-0000-0000-0000-000000000000',
    category: 'ECONOMY', transmission: 'MANUAL', pickupAt: '2027-03-01T10:00:00', returnAt: '2027-03-02T10:00:00', driverAge: 30 },
});

test('cart signed out: the page renders (no item, no code check, no crash)', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('/cart');
  await expect(page.locator('h1, h2').first()).toBeVisible(); // the cart or, for a guest, the sign-in page
  await page.waitForTimeout(1000);
  expect(errors).toEqual([]);
});

test('cart signed in with an item: typing a wrong code says so under the field, the page keeps rendering', async ({ context }) => {
  const s = loadState();
  const session = await login(s.customer);
  await signIn(context, s.customer);
  await context.addInitScript(([key, value]) => { localStorage.setItem(key, value); },
    [`waylo_cart.${session.userId}`, JSON.stringify([item('e2e-promo-1')])] as const);
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('/cart');
  await expect(page.getByText(/E2E test aracı/).first()).toBeVisible(); // the cart shows "... veya benzeri"
  const field = page.getByLabel('Promosyon kodu');
  await field.fill('YANLISKOD' + Date.now().toString(36).toUpperCase());
  await expect(page.locator('#cart-promo-state')).toContainText('Promosyon kodu geçersiz', { timeout: 10_000 });
  await expect(field).toHaveAttribute('aria-invalid', 'true');
  await field.fill('');
  await expect(page.locator('#cart-promo-state')).toHaveText(''); // bdea97be: the hint only with a code
  expect(errors).toEqual([]);
  await page.evaluate(key => localStorage.removeItem(key), `waylo_cart.${session.userId}`);
});
