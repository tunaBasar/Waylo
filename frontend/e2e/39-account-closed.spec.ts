import { expect, test } from '@playwright/test';
import { createTrackedUser, signIn } from './helpers';

// z6 / finding 183: after "Silmeyi onayla" the web shows /hesap-kapatildi ("Hesabınız kapatıldı", what was erased and
// kept), signed out. It fell to /login?next=/hesap-kapatildi with an empty form because the page sat behind the sign-in
// guard (lib/auth PUBLIC_PATHS). A fresh throw-away customer without orders closes the account.

test('closing the account lands on the closed page, not on the sign-in form', async ({ page, context }) => {
  test.setTimeout(120_000);
  const who = await createTrackedUser('closing', 'Kapanis');
  await signIn(context, who);
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Hesabı Sil' }).click();
  await page.getByLabel('Mevcut şifreniz').fill(who.password);
  await page.getByRole('button', { name: 'Silmeyi onayla' }).click();
  await page.waitForURL(/\/hesap-kapatildi/, { timeout: 30_000 });
  await expect(page).not.toHaveURL(/\/login/);
  await expect(page.getByRole('heading', { level: 1, name: 'Hesabınız kapatıldı' })).toBeVisible();
  // it stays there (the guard would move a signed-out visitor to /login after the session is read)
  await page.waitForTimeout(2000);
  await expect(page).toHaveURL(/\/hesap-kapatildi$/);
});
