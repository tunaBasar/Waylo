import { expect, test } from '@playwright/test';
import { TINY_PDF, createUser, isoDate, loadState, patchState, pickDate, psql, randomVkn, signIn } from './helpers';

// The wizard's document tiles must be told apart by their accessible name: with two fields called only "Belge numarası"
// a person (or a screen reader user, or a script) who fills the field by its name types into the first tile, and the
// number of the tax certificate ends up on the D1 authorization that goes to the authority check.
test('bus application wizard: each document keeps the number typed into its own tile', async ({ page, context }) => {
  const account = await createUser('busapp', 'Berk');
  patchState({ emails: [...loadState().emails, account.email] });
  await signIn(context, account);

  await page.goto('/isletme/basvuru');
  await page.getByRole('radio', { name: /Otobüs firması/ }).click();
  await page.getByRole('button', { name: 'Devam et' }).click();
  await page.getByLabel('Firma unvanı').fill('Berk Turizm A.Ş.');
  await page.getByLabel('Yetkili ad soyad').fill('Berk Test');
  await page.getByLabel('Görevi').fill('Müdür');
  await page.getByLabel('Telefon').fill('+90 532 000 00 00');
  await page.getByRole('button', { name: 'Kaydet ve devam et' }).click();
  await expect(page.getByRole('heading', { name: 'Belgelerinizi yükleyin' })).toBeVisible();

  const tax = randomVkn();
  const d1 = `D1-E2E-${Date.now().toString(36)}`;
  const tiles = page.getByRole('listitem');
  const d1Tile = tiles.filter({ hasText: 'Yetki belgesi (D1)' }).first();
  const taxTile = tiles.filter({ hasText: 'Vergi levhası' }).first();

  // the tax tile first, by its own accessible name only (no tile scoping)
  await taxTile.locator('input[type=file]').setInputFiles({ name: 'belge.pdf', mimeType: 'application/pdf', buffer: TINY_PDF });
  await page.getByRole('textbox', { name: /^Vergi numarası .*: Vergi levhası/ }).fill(tax);
  await taxTile.getByRole('button', { name: 'Yükle', exact: true }).click();
  await expect(taxTile.getByText('İncelemede')).toBeVisible();

  await d1Tile.locator('input[type=file]').setInputFiles({ name: 'belge.pdf', mimeType: 'application/pdf', buffer: TINY_PDF });
  await page.getByRole('textbox', { name: /^Belge numarası: Yetki belgesi \(D1\)/ }).fill(d1);
  await pickDate(page, page.getByRole('button', { name: /^Geçerlilik bitişi/ }), isoDate(400));
  await d1Tile.getByRole('button', { name: 'Yükle', exact: true }).click();
  await expect(d1Tile.getByText('İncelemede')).toBeVisible();

  const orgId = psql('auth_db', `SELECT o.id FROM organizations o JOIN organization_memberships m ON m.organization_id = o.id
    JOIN users u ON u.id = m.user_id WHERE u.email = '${account.email}' LIMIT 1`);
  patchState({ orgIds: [...loadState().orgIds, orgId] });
  expect(psql('bus_db', `SELECT document_number FROM documents WHERE organization_id = '${orgId}' AND type = 'TAX_CERTIFICATE'`)).toBe(tax);
  expect(psql('bus_db', `SELECT document_number || '|' || authorization_number FROM documents WHERE organization_id = '${orgId}' AND type = 'TRANSPORT_AUTHORIZATION'`)).toBe(`${d1}|${d1}`);
});
