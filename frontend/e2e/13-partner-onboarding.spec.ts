import { expect, test } from '@playwright/test';
import { TINY_PDF, createUser, randomVkn, loadState, patchState, psql, signIn } from './helpers';

test('a new user applies as a hotel business through the wizard and sees the pending status', async ({ page, context }) => {
  const account = await createUser('onboard', 'Kaya');
  // teardown removes the user and the organization it creates (live-test hygiene, F26)
  patchState({ emails: [...loadState().emails, account.email] });
  await signIn(context, account);

  // Without an organization only the overview is reachable
  await page.goto('/partner/orders');
  await expect.poll(() => new URL(page.url()).pathname).toBe('/');

  // The customer footer leads to the public business site, its CTA to the wizard
  await page.goto('/');
  await page.getByRole('link', { name: 'Waylo İşletme' }).first().click();
  await expect(page).toHaveURL(/\/isletme$/);
  await page.getByRole('link', { name: 'İşletme başvurusu yap' }).first().click();
  await expect(page).toHaveURL(/\/isletme\/basvuru$/);

  // 1 İşletme türü
  await page.getByRole('radio', { name: /Otel/ }).click();
  await page.getByRole('button', { name: 'Devam et' }).click();

  // 2 Firma ve yetkili
  await page.getByLabel('Firma unvanı').fill('Kaya Otelcilik Ltd. Şti.');
  await page.getByLabel('Yetkili ad soyad').fill('Ayşe Kaya');
  await page.getByLabel('Görevi').fill('Genel müdür');
  await page.getByLabel('Telefon').fill('+90 532 000 00 00');
  await page.getByRole('button', { name: 'Kaydet ve devam et' }).click();

  // 3 Tesis
  await page.getByLabel('Tesis adı').fill('Kaya Butik Otel');
  await page.getByLabel('İl', { exact: true }).fill('Antalya');
  await page.getByLabel('Adres').fill('E2E only');
  await page.getByRole('button', { name: 'Tesisi kaydet' }).click();
  await expect(page.getByText('Kaydedildi', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Devam et' }).click();

  // 4 Belgeler: vergi levhası and the tourism certificate of the hotel
  for (const title of ['Vergi levhası', 'Turizm işletmesi belgesi']) {
    const tile = page.getByRole('listitem').filter({ hasText: title }).first();
    await tile.locator('input[type=file]').setInputFiles({ name: 'belge.pdf', mimeType: 'application/pdf', buffer: TINY_PDF });
    await tile.getByRole('textbox', { name: /(Vergi|Belge) numarası/ }).fill( // D137: 'Vergi numarası (...)' for the tax tile
      title === 'Vergi levhası' ? randomVkn() : `2019/48-${Date.now() % 100000}, Sınıf: Pansiyon`);
    await tile.getByRole('button', { name: 'Yükle', exact: true }).click();
    await expect(tile.getByText('İncelemede')).toBeVisible();
  }
  await page.getByRole('button', { name: 'Özete geç' }).click();

  // 5 Özet ve gönder
  await expect(page.getByText('Kaya Otelcilik Ltd. Şti.').first()).toBeVisible();
  await page.getByRole('button', { name: 'Başvuruyu gönder' }).click();
  await expect(page.getByRole('heading', { name: 'Başvurunuz alındı' })).toBeVisible();

  const orgId = psql('auth_db', `SELECT o.id FROM organizations o JOIN organization_memberships m ON m.organization_id = o.id
    JOIN users u ON u.id = m.user_id WHERE u.email = '${account.email}' LIMIT 1`);
  expect(orgId).toMatch(/^[0-9a-f-]{36}$/);
  patchState({ orgIds: [...loadState().orgIds, orgId] });
  expect(psql('auth_db', `SELECT submitted_at IS NOT NULL FROM organizations WHERE id = '${orgId}'`)).toBe('t');

  // The partner panel shows the pending application, and the wizard resumes as "inceleniyor"
  await page.goto('/partner');
  await expect(page.getByTestId('application-notice')).toContainText('Başvurunuz inceleniyor, gönderildi');
  await page.goto('/isletme/basvuru');
  await expect(page.getByRole('heading', { name: 'Başvurunuz inceleniyor' })).toBeVisible();
});
