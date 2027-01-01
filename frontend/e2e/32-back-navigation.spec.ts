import { expect, test, type Page } from '@playwright/test';
import { deleteOrders, expectNoRawIcons, isoDate, loadState, patchState, pickDate, psql, signIn } from './helpers';

// Back navigation (lib/use-page-shown). next.config has cacheComponents: a page left with router.push stays alive hidden
// (React Activity) and comes back with the state of the moment it was left. These flows must find live buttons and fresh
// data on the way back: hotel "Seç" -> offer -> back -> choose again; car "Sepete ekle" -> cart -> back -> add another;
// cart purchase -> orders -> back (empty cart); cancel on the orders page -> cart -> back (still cancelled, no old preview).
// Clean-up: the order of this spec with deleteOrders (also listed in state.orderIds for the global teardown).

const orderIds: string[] = [];

test.afterAll(() => {
  deleteOrders(orderIds);
});

/** A round trip at the branch of the one vehicle: it stays where it is, and two rentals keep the parity of spec 02. */
async function searchCar(page: Page, from: string, start: number) {
  const s = loadState();
  const [city, pickup, ret] = await page.locator('select').all();
  await city.selectOption(s.carCity);
  await pickup.selectOption({ label: `${from} (${s.carCity})` });
  await ret.selectOption({ label: `${from} (${s.carCity})` });
  await pickDate(page, page.getByLabel('Alış tarihi'), isoDate(start));
  await pickDate(page, page.getByLabel('Teslim tarihi'), isoDate(start + 2));
  await page.getByRole('button', { name: 'Ara', exact: true }).click();
  await expect(page.getByText('Fiat Egea').first()).toBeVisible();
}

test('hotel: Seç, back, the room buttons are live and a second choice opens a new offer', async ({ page, context }) => {
  const s = loadState();
  await signIn(context, s.customer);
  await page.goto(`/hotels/${s.hotelId}?checkIn=${s.checkIn}&checkOut=${s.checkOut}&rooms=1&adults=2`);
  const choose = page.getByRole('button', { name: /^Seç: / }).first();
  await expect(choose).toBeEnabled();
  await choose.click();
  await page.waitForURL(/\/quotes\//);
  const first = page.url();

  await page.goBack();
  await page.waitForURL(/\/hotels\//);
  await expect(page.getByText('Yükleniyor...')).toHaveCount(0);
  await expect(choose).toBeEnabled();
  await choose.click();
  await page.waitForURL(/\/quotes\//);
  expect(page.url()).not.toBe(first); // a new quote, not the old page
  await expectNoRawIcons(page);
});

test('car: Sepete ekle, back, add another; buy; back shows the empty cart; cancel, leave, back', async ({ page, context }) => {
  const s = loadState();
  await signIn(context, s.customer);
  // where the one vehicle stands (spec 02 alternates one-way rentals A->B, B->A)
  const done = Number(psql('car_rental_db', `SELECT count(*) FROM rentals WHERE organization_id='${s.carOrgId}' AND pickup_branch_id <> return_branch_id`));
  const at = done % 2 === 0 ? s.carBranchAName : s.carBranchBName;
  await page.goto('/vehicles');
  await expect(page.locator('select').first().locator('option', { hasText: s.carCity })).toHaveCount(1);
  await searchCar(page, at, 40);

  const add = page.getByRole('button', { name: 'Sepete ekle' }).first();
  await add.click();
  await page.waitForURL(/\/cart/);
  await expect(page.locator('li', { hasText: 'Fiat Egea' })).toHaveCount(1);

  await page.goBack();
  await page.waitForURL(/\/vehicles/);
  await expect(page.getByText('Ekleniyor...')).toHaveCount(0);
  await expect(add).toBeEnabled();
  await searchCar(page, at, 45); // another rental, later dates
  await add.click();
  await page.waitForURL(/\/cart/);
  await expect(page.locator('li', { hasText: 'Fiat Egea' })).toHaveCount(2);

  // purchase, then back: the cart is empty, not the bought list
  await page.getByRole('button', { name: 'Sepeti satın al' }).click();
  await page.waitForURL(/\/orders\?created=/);
  const orderId = new URL(page.url()).searchParams.get('created')!;
  orderIds.push(orderId);
  patchState({ orderIds: [...loadState().orderIds, orderId] });
  await page.goBack();
  await page.waitForURL(/\/cart/);
  await expect(page.getByText('Sepetiniz boş.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sepeti satın al' })).toHaveCount(0);

  // cancel on the orders page, open a preview again, leave, back: cancelled, no preview of the last visit
  await page.goForward();
  await page.waitForURL(/\/orders\?created=/);
  const card = page.locator(`[data-testid="order-card"][data-order-id="${orderId}"]`);
  await card.getByTestId('cancel-button').click();
  await expect(card.getByTestId('cancel-confirm')).toBeVisible();
  await page.getByRole('link', { name: /^Sepet/ }).first().click();
  await page.waitForURL(/\/cart/);
  await page.goBack();
  await page.waitForURL(/\/orders/);
  await expect(card.getByTestId('cancel-confirm')).toHaveCount(0); // the refund preview of the last visit is gone
  await card.getByTestId('cancel-button').click();
  await card.getByTestId('cancel-confirm-button').click();
  await expect(card).toContainText('İptal edildi');
  await page.getByRole('link', { name: /^Sepet/ }).first().click();
  await page.waitForURL(/\/cart/);
  await page.goBack();
  await page.waitForURL(/\/orders/);
  await expect(card).toContainText('İptal edildi');
  await expect(card.getByTestId('cancel-button')).toHaveCount(0);
  await expect(card.getByTestId('cancel-confirm')).toHaveCount(0);
  await expectNoRawIcons(page);
});
