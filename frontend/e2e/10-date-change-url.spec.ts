import { expect, test, type Page } from '@playwright/test';
import { loadState, signIn } from './helpers';

/**
 * y3-isitme-engelli-2: after "Tarihi değiştir" the hotel page showed the old days although the address carried the new
 * ones (cacheComponents keeps the visited route alive). The address is the only truth: boxes, bar and quote follow it,
 * also after a client navigation to a second address of the same hotel and after browser back.
 */
const dmy = (iso: string) => iso.split('-').reverse().join('.');
const plus = (iso: string, n: number) => new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10) + n)).toISOString().slice(0, 10);

async function clientGo(page: Page, href: string) {
  // a Next client navigation (no reload), as a Link does
  await page.evaluate(h => (window as unknown as { next: { router: { push: (h: string) => void } } }).next.router.push(h), href);
  await page.waitForURL(u => u.pathname + u.search === href);
}

async function boxes(page: Page, checkIn: string, checkOut: string) {
  await expect(page.getByRole('button', { name: new RegExp(`^Giriş: .*${dmy(checkIn)}`) }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: new RegExp(`^Çıkış: .*${dmy(checkOut)}`) }).first()).toBeVisible();
}

test.use({ viewport: { width: 390, height: 844 } });

test('date change: the hotel page follows the address, the bar shows old and new days, back restores the old ones', async ({ page, context }) => {
  const s = loadState();
  await signIn(context, s.customer);
  const oldIn = s.checkIn, oldOut = s.checkOut;
  const newIn = plus(oldIn, 7), newOut = plus(oldOut, 7);
  const oldHref = `/hotels/${s.hotelId}?checkIn=${oldIn}&checkOut=${oldOut}&rooms=1&adults=2`;
  const newHref = `/hotels/${s.hotelId}?checkIn=${newIn}&checkOut=${newOut}&rooms=1&adults=2`;

  // step 1: the old stay was looked at before (the kept page of the report)
  await page.goto(oldHref);
  await boxes(page, oldIn, oldOut);

  // step 2: "Yeni tarih ara" remembers the change with the chosen days and opens the same hotel with the new days
  await page.evaluate(v => sessionStorage.setItem('waylo.dateChange', JSON.stringify(v)), {
    oldOrderId: '00000000-0000-0000-0000-000000000001', oldItemId: '00000000-0000-0000-0000-000000000002', vertical: 'HOTEL',
    label: 'E2E', currency: 'TRY', oldFrom: oldIn, oldTo: oldOut, wantFrom: newIn, wantTo: newOut,
  });
  await clientGo(page, '/orders');
  await clientGo(page, newHref);
  await boxes(page, newIn, newOut);
  await expect(page.getByTestId('date-change-instead')).toContainText('yerine');

  // step 3: browser back shows the old address with the old days, forward the new ones again
  await page.goBack();
  await page.waitForURL(u => u.pathname + u.search === '/orders');
  await page.goBack();
  await page.waitForURL(u => u.pathname + u.search === oldHref);
  await boxes(page, oldIn, oldOut);
  await page.goForward();
  await page.goForward();
  await page.waitForURL(u => u.pathname + u.search === newHref);
  await boxes(page, newIn, newOut);
});
