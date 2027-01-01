import { expect, test } from '@playwright/test';
import { loadState, pickDate } from './helpers';

// Live 31.12 (form draft): a guest fills the group request on /kurumsal, sends it, signs in on the way, and comes back
// to the same form still filled (memory only, nothing written to storage).
test('kurumsal: a guest keeps the typed group request through the sign-in', async ({ page }) => {
  const s = loadState();
  await page.goto('/kurumsal');
  await expect(page.getByTestId('group-sign-in')).toBeVisible();
  await page.getByTestId('gr-kind').selectOption({ index: 1 });
  await page.getByTestId('gr-org').fill('E2E Okulu');
  await page.getByRole('group', { name: 'İhtiyaçlar' }).getByRole('button').first().click();
  await page.getByLabel('Nereye').fill('Antalya');
  await page.getByLabel('Yetişkin').fill('12');
  await page.getByLabel('Ad soyad').fill('Ayşe Öğretmen');
  await page.getByTestId('gr-contact-phone').fill('5321112233'); // the institution has its own phone field now
  await page.getByLabel('E-posta').fill('ayse.ogretmen@example.test');
  const start = new Date(Date.now() + 40 * 86_400_000).toISOString().slice(0, 10);
  const end = new Date(Date.now() + 43 * 86_400_000).toISOString().slice(0, 10);
  await pickDate(page, page.getByRole('button', { name: /^Gidiş/ }), start);
  await pickDate(page, page.getByRole('button', { name: /^Dönüş/ }), end);
  await page.getByTestId('gr-submit').click();
  await page.waitForURL(/\/login\?next=%2Fkurumsal/);
  // the sign-in form (its own ids; the group form's contact e-mail can be in the page too)
  const signInForm = page.locator('form').filter({ has: page.locator('input[type=password]') });
  await signInForm.getByRole('textbox', { name: 'E-posta' }).fill(s.customer.email);
  await signInForm.locator('input[type=password]').fill(s.customer.password);
  await signInForm.getByRole('button', { name: /Giriş Yap/ }).click();
  await page.waitForURL(/\/kurumsal$/);
  await expect(page.getByTestId('group-sign-in')).toHaveCount(0);
  await expect(page.getByTestId('gr-org')).toHaveValue('E2E Okulu');
  await expect(page.getByLabel('Nereye')).toHaveValue('Antalya');
  await expect(page.getByLabel('Ad soyad')).toHaveValue('Ayşe Öğretmen');
});
