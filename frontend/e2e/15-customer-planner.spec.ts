import { expect, test } from '@playwright/test';
import { expectNoRawIcons, loadState, signIn } from './helpers';

test('customer: trip planner home -> city -> discover card with price -> hotel calendar with priced days', async ({ page, context }) => {
  const s = loadState();
  await signIn(context, s.customer);

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Nereye gitmek istersiniz?' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Tatil' })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('combobox', { name: 'Tatil şehri' }).fill(s.hotelCity);
  await page.getByRole('option', { name: s.hotelCity, exact: true }).click(); // typeahead: pick the city from the list
  // the fixture stock is around day 50
  await page.getByRole('button', { name: '1-2 ay sonra' }).click();
  await page.getByRole('button', { name: 'Otelleri göster' }).click();

  await page.waitForURL(/\/plan\?/);
  await expect(page.getByRole('heading', { name: `${s.hotelCity} otelleri` })).toBeVisible();
  await expect(page.getByText('1-2 ay sonra · 2 yetişkin')).toBeVisible();
  const card = page.getByTestId('plan-hotel-card').filter({ hasText: s.hotelName });
  await expect(card).toBeVisible();
  await expect(card).toContainText('En uygun gece'); // the card names the cheapest single night, the average comes with dates
  await expect(card).toContainText('1.000,00'); // cheapest fixture night
  await expect(card).toContainText('2 müsait gece');
  await expectNoRawIcons(page);

  await card.click();
  await page.waitForURL(/\/plan\/hotel\//);
  await expect(page.getByRole('heading', { name: s.hotelName })).toBeVisible();
  await expect(page.getByRole('button', { name: /, 1\.000 TL$/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /, 1\.500 TL$/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /, dolu$/ }).first()).toBeDisabled();
  await expectNoRawIcons(page);
});