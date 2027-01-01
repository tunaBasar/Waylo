import { randomBytes } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { adminAccount, createTrackedUser, expectNoRawIcons, isoDate, loadState, pickDate, psql, signIn, TINY_JPEG, pickReturnBranch } from './helpers';

// Sources: frontend/src/app/(customer)/profile/LicenceSection.tsx (labels, buttons, status text),
// frontend/src/lib/licence.ts (statusLabel, licenceErrorMessage), frontend/src/app/admin/driver-licences/page.tsx,
// frontend/src/app/(customer)/cart/page.tsx (error box), frontend/src/app/(customer)/vehicles/page.tsx.
const REQUIRED_TEXT = 'Araç kiralamak için onaylı ehliyet gerekir. Ehliyetinizi yükleyin.';

test('licence: customer uploads on the profile, admin approves in the UI, customer sees Onaylandı', async ({ page, context, browser }) => {
  const customer = await createTrackedUser('lic', 'Ehliyetli');
  const fullName = `Ehliyet E2E ${randomBytes(3).toString('hex')}`;
  await signIn(context, customer);

  await page.goto('/profile');
  const section = page.locator('#ehliyet');
  await expect(section.getByRole('heading', { name: 'Ehliyet' })).toBeVisible();
  await expect(section.getByText(REQUIRED_TEXT)).toBeVisible(); // no licence yet
  await section.getByLabel('Ad soyad (ehliyetteki gibi)').fill(fullName);
  await section.getByLabel('Sınıf', { exact: true }).selectOption('B');
  await section.getByRole('textbox', { name: 'Doğum tarihi' }).fill('15.03.1985'); // i3: a birth date is typed
  await pickDate(page, section.getByLabel('Veriliş tarihi'), '2010-06-01');
  await pickDate(page, section.getByLabel('Geçerlilik tarihi'), isoDate(3650));
  const licenceFiles = section.locator('input[type=file]');
  await licenceFiles.nth(0).setInputFiles({ name: 'front.jpg', mimeType: 'image/jpeg', buffer: TINY_JPEG });
  await licenceFiles.nth(1).setInputFiles({ name: 'back.jpg', mimeType: 'image/jpeg', buffer: TINY_JPEG });
  await section.getByRole('button', { name: 'Ehliyeti yükle' }).click();

  await expect(section.getByText('Ehliyetiniz yüklendi ve incelemeye alındı.')).toBeVisible();
  await expect(section.getByText('Onay bekliyor', { exact: true })).toBeVisible();
  await expect(section.getByText('Ehliyetiniz inceleniyor. Alışına 24 saatten fazla kalan araçları şimdi kiralayabilirsiniz.')).toBeVisible();
  await expectNoRawIcons(page);

  // admin approves in a separate browser context
  const adminCtx = await browser.newContext();
  try {
    await signIn(adminCtx, adminAccount());
    const admin = await adminCtx.newPage();
    await admin.goto('/admin/driver-licences');
    await expect(admin.getByRole('heading', { name: 'Ehliyet Onayları' })).toBeVisible();
    const card = admin.getByRole('row').filter({ hasText: fullName });
    await expect(card).toHaveCount(1);
    await expect(card.getByText('Onay bekliyor', { exact: true })).toBeVisible();
    await expect(card.getByAltText('Ön yüz')).toBeVisible(); // images are fetched with the bearer token
    // w1-operasyon-3: "Onayla" first names the unticked field; the employee ticks the five typed fields against the picture
    await card.getByRole('button', { name: 'Onayla', exact: true }).click();
    await expect(card.getByRole('alert')).toContainText('Ad soyad');
    for (const box of await card.getByTestId('licence-check').getByRole('checkbox').all()) await box.check();
    await card.getByRole('button', { name: 'Onayla', exact: true }).click();
    // the list shows the Bekleyen tab: the approved licence leaves it and is under Onaylı
    await expect(card).toHaveCount(0);
    await admin.getByRole('button', { name: 'Onaylı', exact: true }).click();
    await expect(card.getByText('Onaylandı', { exact: true })).toBeVisible();
    await expect(card.getByRole('button', { name: 'Onayla', exact: true })).toHaveCount(0);
  } finally { await adminCtx.close(); }

  await page.reload();
  await expect(page.locator('#ehliyet').getByText('Onaylandı', { exact: true })).toBeVisible();
  await expectNoRawIcons(page);
});

test('licence: a customer without a licence gets the DRIVER_LICENCE_REQUIRED text when buying the fixture car', async ({ page, context }) => {
  const s = loadState();
  const customer = await createTrackedUser('nolic', 'Ehliyetsiz');
  await signIn(context, customer);

  // same search steps as 02-customer-car.spec.ts, far-away dates so nothing of the fixture clashes
  await page.goto('/vehicles');
  await expect(page.locator('select').first().locator('option', { hasText: s.carCity })).toHaveCount(1);
  const [city, pickup, ret] = await page.locator('select').all();
  await city.selectOption(s.carCity);
  const done = Number(psql('car_rental_db', `SELECT count(*) FROM rentals WHERE organization_id='${s.carOrgId}'`));
  const [from, to] = done % 2 === 0 ? [s.carBranchAName, s.carBranchBName] : [s.carBranchBName, s.carBranchAName];
  await pickup.selectOption({ label: `${from} (${s.carCity})` });
  await pickReturnBranch(ret, to);
  await pickDate(page, page.getByLabel('Alış tarihi'), isoDate(150));
  await pickDate(page, page.getByLabel('Teslim tarihi'), isoDate(152));
  await page.getByRole('button', { name: 'Ara', exact: true }).click();
  await expect(page.getByText('Fiat Egea').first()).toBeVisible();

  await page.getByRole('button', { name: 'Sepete ekle' }).click(); // a direct add opens the cart
  await page.waitForURL(/\/cart/);
  await page.getByRole('button', { name: 'Sepeti satın al' }).click();

  // cart/page.tsx renders licenceErrorMessage(code) plus the "Ehliyetime git" link
  await expect(page.getByText(REQUIRED_TEXT).first()).toBeVisible(); // the error and the car licence note say it both
  const link = page.getByRole('link', { name: 'Ehliyetime git' });
  await expect(link).toBeVisible();
  await link.click();
  await page.waitForURL(/\/profile/);
  await expect(page.locator('#ehliyet').getByText(REQUIRED_TEXT)).toBeVisible();
  await expectNoRawIcons(page);
});