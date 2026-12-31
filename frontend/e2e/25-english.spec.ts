import { expect, test } from '@playwright/test';
import { loadState, signIn } from './helpers';

// DECISIONS-3112-CONTRACT 9.1: the English cookie switches the customer chrome and <html lang>; partner stays Turkish.
test('english: cookie waylo_lang=en gives English header, html lang and settings; Turkish without the cookie', async ({ page, context, baseURL }) => {
  const s = loadState();
  await signIn(context, s.customer);

  // Without a stored choice everything is Turkish, also in an English browser (detection waits for phase 2).
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'tr');
  await expect(page.getByRole('navigation', { name: 'Ürünler' })).toBeAttached();

  await context.addCookies([{ name: 'waylo_lang', value: 'en', url: baseURL ?? 'http://localhost:3000' }]);
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('navigation', { name: 'Products' })).toBeAttached();
  await expect(page.getByRole('link', { name: 'Cart' })).toBeVisible();

  await page.goto('/settings');
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
  await expect(page.getByText('Display currency')).toBeVisible();
  await expect(page.getByRole('radio', { name: 'English' })).toBeChecked();

  // Switching back stores Turkish and reloads.
  await page.getByText('Türkçe', { exact: true }).first().click();
  await page.waitForLoadState('load');
  await expect(page.locator('html')).toHaveAttribute('lang', 'tr');
  await expect(page.getByRole('heading', { name: 'Ayarlar' })).toBeVisible();

  // Partner, admin and /isletme stay Turkish with the English cookie.
  await context.addCookies([{ name: 'waylo_lang', value: 'en', url: baseURL ?? 'http://localhost:3000' }]);
  await page.goto('/isletme');
  await expect(page.locator('html')).toHaveAttribute('lang', 'tr');
});
