import { expect, test } from '@playwright/test';
import { createTrackedUser, expectNoRawIcons, loadState, pickDate, signIn } from './helpers';

// Sources: frontend/src/components/FavouriteHeart.tsx (testid favourite-heart, aria-label, aria-busy; no aria-pressed since
// e9c9d3a: the label itself names the state), frontend/src/lib/favourites.ts (labels, empty text), frontend/src/app/(customer)/favourites/page.tsx (testid favourite-hotel-card),
// frontend/src/app/(customer)/hotels/page.tsx (heart next to every result, the search form as in 01-customer-hotel.spec.ts).
test('customer: heart the fixture hotel -> favourites page lists it -> remove -> empty state', async ({ page, context }) => {
  const s = loadState();
  const customer = await createTrackedUser('fav', 'Favori');
  await signIn(context, customer);

  await page.goto('/favourites');
  await expect(page.getByRole('heading', { name: 'Favorilerim' })).toBeVisible();
  await expect(page.getByText('Henüz favori oteliniz yok.')).toBeVisible();

  await page.goto('/hotels');
  await page.getByPlaceholder('Şehir girin').fill(s.hotelCity);
  await page.getByRole('option', { name: s.hotelCity, exact: true }).click();
  await pickDate(page, page.getByRole('button', { name: /^Giriş: / }), s.checkIn);
  await pickDate(page, page.getByRole('button', { name: /^Çıkış: / }), s.checkOut);
  await page.getByRole('spinbutton').nth(1).fill('2');
  await page.getByRole('button', { name: 'Ara' }).first().click();
  const result = page.getByRole('link', { name: new RegExp(s.hotelName) });
  await expect(result).toBeVisible();
  // the heart is a sibling of the link inside the result wrapper div
  const heart = page.getByTestId('favourite-heart').filter({ visible: true }).first();
  await expect(heart).toHaveAttribute('aria-label', /^Favorilere ekle: /);
  await heart.click();
  await expect(heart).toHaveAttribute('aria-label', /^Favorilerden çıkar: /);
  // the optimistic flip precedes the PUT: wait until the write has finished before leaving the page
  await expect(heart).not.toHaveAttribute('aria-busy', 'true');

  await page.goto('/favourites');
  const card = page.getByTestId('favourite-hotel-card').filter({ hasText: s.hotelName });
  await expect(card).toBeVisible();
  await expect(card).toContainText(s.hotelCity);
  await expectNoRawIcons(page);

  const remove = page.getByTestId('favourite-heart');
  await expect(remove).toHaveAttribute('aria-label', /^Favorilerden çıkar: /);
  const removed = page.waitForResponse(r => r.url().includes('/api/favourites/hotels/') && r.request().method() === 'DELETE');
  await remove.click();
  expect((await removed).ok()).toBe(true);
  await expect(page.getByTestId('favourite-hotel-card')).toHaveCount(0);
  await expect(page.getByText('Henüz favori oteliniz yok.')).toBeVisible();

  // persisted server side
  await page.reload();
  await expect(page.getByText('Henüz favori oteliniz yok.')).toBeVisible();
});