import { expect, test } from '@playwright/test';
import { loadState } from './helpers';

// Sources: frontend/src/components/calendar/DateField.tsx (pendingFocus, Tab trap, spoken name), calendar-utils.ts (kindBounds, yearWindow),
// frontend/src/app/(customer)/layout.tsx (skip link, main#icerik), frontend/src/lib/form-errors.tsx (FormError), app/login/page.tsx.
test('customer: skip link is the first Tab stop and jumps to main', async ({ page }) => {
  await page.goto('/hotels');
  // The skip link is rendered by the client after the auth guard's spinner, so wait for the page first.
  // Otherwise Tab can be pressed while nothing is focusable yet.
  await expect(page.locator('main#icerik')).toBeVisible();
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'İçeriğe geç' });
  await expect(skip).toBeFocused();
  await expect(skip).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.locator('main#icerik')).toBeFocused();
});

test('calendar: spoken value, arrows into the next month, Tab stays inside, Escape returns to the field', async ({ page }) => {
  const s = loadState();
  await page.goto('/hotels');
  const field = page.getByRole('button', { name: /^Giriş: / });
  await expect(field).toBeVisible();
  await field.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();

  // years: today and the next year only, never 100 years back
  const years = await dialog.getByLabel('Yıl').locator('option').allTextContents();
  expect(years.length).toBeLessThanOrEqual(3);

  // PageDown reaches a month that is not drawn: the focus lands on a day of the new month
  const first = dialog.locator('[data-cal-day]:focus');
  await expect(first).toHaveCount(1);
  const before = await first.getAttribute('data-cal-day');
  await page.keyboard.press('PageDown');
  const after = dialog.locator('[data-cal-day]:focus');
  await expect(after).toHaveCount(1);
  expect(await after.getAttribute('data-cal-day')).not.toBe(before);

  // Tab never leaves the open calendar, and the days stay reachable: keep pressing Tab until a day has the focus
  const controls = await dialog.locator('button:not(:disabled), select').count();
  let onDay = false;
  for (let i = 0; i < controls + 1 && !onDay; i++) {
    await page.keyboard.press('Tab');
    await expect(dialog.locator(':focus')).toHaveCount(1);
    onDay = (await dialog.locator('[data-cal-day]:focus').count()) === 1;
  }
  expect(onDay, 'Tab reaches a day again inside the dialog').toBe(true);

  // choosing a day closes it and the field says the date
  await page.keyboard.press('Enter');
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Giriş: \d{1,2} \p{L}+ \d{4}$/u })).toBeFocused();

  // Escape closes and returns to the field
  await page.getByRole('button', { name: /^Giriş: / }).click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Giriş: / })).toBeFocused();
  expect(s.hotelCity).toBeTruthy();
});

test('login: a failed submit is announced as an alert and the focus moves to the first wrong field', async ({ page }) => {
  await page.goto('/login');
  await page.locator('input[type="email"]').fill('yok-boyle-biri@example.com');
  await page.locator('input[type="password"]').fill('YanlisSifre123');
  await page.getByRole('button', { name: /^Giriş/ }).first().click();
  const alert = page.getByRole('alert').filter({ hasText: /\S/ }).first();
  await expect(alert).toBeVisible();
  await expect(page.locator('input[type="email"]')).toBeFocused();
  await expect(page.locator('input[type="email"]')).toHaveAttribute('aria-invalid', 'true');

  // the same failure a second time: the focus is moved again (blind user presses the button again)
  await page.locator('input[type="password"]').focus();
  await page.getByRole('button', { name: /^Giriş/ }).first().click();
  await expect(page.locator('input[type="email"]')).toBeFocused();
});
