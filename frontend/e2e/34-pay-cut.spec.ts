import { expect, test, type Page } from '@playwright/test';
import { deleteOrders, isoDate, loadState, patchState, pickDate, psql, signIn, pickReturnBranch } from './helpers';

// y10 01.01.2027: the line breaks while paying. The confirm request is held back (8 s: "Ödemenizin sonucunu kontrol
// ediyoruz. Tekrar basmayın.", buttons locked) and then cut; the order is asked again when the line is back, the buttons
// unlock only after that, and exactly one confirm request was ever sent. Clean-up: the order of this spec.

const orderIds: string[] = [];
test.afterAll(() => { deleteOrders(orderIds); });

async function carOrder(page: Page): Promise<string> {
  const s = loadState();
  const done = Number(psql('car_rental_db', `SELECT count(*) FROM rentals WHERE organization_id='${s.carOrgId}' AND pickup_branch_id <> return_branch_id`));
  const at = done % 2 === 0 ? s.carBranchAName : s.carBranchBName;
  await page.goto('/vehicles');
  await expect(page.locator('select').first().locator('option', { hasText: s.carCity })).toHaveCount(1);
  const [city, pickup, ret] = await page.locator('select').all();
  await city.selectOption(s.carCity);
  await pickup.selectOption({ label: `${at} (${s.carCity})` });
  await pickReturnBranch(ret, at);
  await pickDate(page, page.getByLabel('Alış tarihi'), isoDate(60));
  await pickDate(page, page.getByLabel('Teslim tarihi'), isoDate(62));
  await page.getByRole('button', { name: 'Ara', exact: true }).click();
  await page.getByRole('button', { name: 'Sepete ekle' }).first().click();
  await page.waitForURL(/\/cart/);
  await page.getByRole('button', { name: 'Sepeti satın al' }).click();
  await page.waitForURL(/\/orders\?created=/);
  const id = new URL(page.url()).searchParams.get('created')!;
  orderIds.push(id);
  patchState({ orderIds: [...loadState().orderIds, id] });
  return id;
}

test('payment with a held and then cut answer: checking text, locked buttons, one confirm, state asked again', async ({ page, context }) => {
  test.setTimeout(150_000);
  const s = loadState();
  await signIn(context, s.customer);
  const orderId = await carOrder(page);
  const card = page.locator('div.rounded-xl', { hasText: `#${orderId.slice(0, 8)}` }).last(); // the card shows the short order number
  const box = card.getByRole('checkbox', { name: /Ön bilgilendirme formunu ve mesafeli satış sözleşmesini okudum/ });
  await box.click();
  await expect(box).toBeChecked();

  let confirms = 0;
  let release: () => void = () => {};
  await page.route('**/api/payments/intents/*/confirm', async route => {
    confirms++;
    await new Promise<void>(r => { release = r; });
    await route.abort('internetdisconnected');
  });
  const pay = card.getByTestId('pay-test-ok');
  await pay.click();
  await expect(card.getByTestId('pay-checking')).toBeVisible({ timeout: 12_000 }); // after 8 s
  await expect(pay).toBeDisabled();

  await context.setOffline(true);
  release(); // the line is cut: the answer never arrives
  await expect(card.getByTestId('pay-checking')).toBeVisible();
  await expect(pay).toBeDisabled();
  await pay.click({ force: true }).catch(() => undefined); // a second press does nothing
  expect(confirms).toBe(1);

  await page.unroute('**/api/payments/intents/*/confirm');
  const reread = page.waitForResponse(r => r.url().endsWith('/api/orders') && r.request().method() === 'GET', { timeout: 20_000 });
  await context.setOffline(false); // "online": the true state is asked by itself
  await reread;
  await expect(card.getByTestId('pay-checking')).toHaveCount(0);
  await expect(pay).toBeEnabled(); // not paid (the confirm never reached the server): paying again is allowed now
  expect(confirms).toBe(1);
});
