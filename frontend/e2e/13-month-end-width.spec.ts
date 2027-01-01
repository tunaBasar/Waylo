import { expect, test } from '@playwright/test';

/**
 * Okan (w2-finans-3, 1366 px laptop): "Ödenecek" and "Borç" of the month-end table were cut off. At 1366 x 768 the whole
 * table must fit without a horizontal scroll, with the longest real company name and the largest real amounts, the month
 * picker speaks Turkish and the button says Excel. Browser only: every API call is answered here.
 */
const ADMIN = { id: 'u-admin', firstName: 'Okan', lastName: 'Mali', email: 'okan@example.com', role: 'ADMIN', emailVerified: true };
const row = (id: string, title: string, v: number, extra: Record<string, unknown> = {}) => ({
  organizationId: id, currency: 'TRY', legalTitle: title, taxIdMissing: false, opening: v, sales: v * 1.1, commission: v * 0.1,
  withholding: 0, released: v, ledgerDebits: 0, adjustments: 0, reservedForPayout: 0, paidOut: 0, closing: v * 2, toPay: v * 2, debt: 0,
  itemCount: 3, partnerBalance: null, balanced: null, cancelledSales: 0, airlineSettled: 0, wayloDiscount: 0, providerTransferred: 0,
  salesAddUp: true, ...extra,
});
const STATEMENT = {
  month: '2026-12', monthOpen: false, from: '2026-11-30T21:00:00Z', to: '2026-12-31T21:00:00Z',
  rows: [
    row('o1', 'Kaya Oto Kiralama Turizm Ticaret Limited Şirketi', 354232.3, { airlineSettled: 328812.3, taxIdMissing: true }),
    row('o2', 'Waylo Demo Hotels', 84427.22, { debt: 1234567.89 }),
    row('o3', 'Bereket Filo Kiralama', 2318.33, { providerTransferred: 2318.33, ledgerDebits: 2318.33 }),
  ],
  totals: [{ currency: 'TRY', opening: 1, released: 2, closing: 3, ledger: 3, matchesLedger: true }],
};

test('D136 4: the month-end table fits 1366 px with Ödenecek and Borç visible', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.addInitScript(u => {
    sessionStorage.setItem('waylo_user', JSON.stringify(u)); sessionStorage.setItem('waylo_token', 'adm-a'); sessionStorage.setItem('waylo_refresh', 'adm-r');
  }, ADMIN);
  await page.route('**/api/**', route => {
    const url = route.request().url();
    const data = url.includes('/api/admin/month-end?') ? STATEMENT : url.includes('/month-end/waiting') ? [] : url.includes('/api/admin/organizations') ? [] : url.includes('/api/auth/me') || url.includes('/api/me') ? ADMIN : null;
    return route.fulfill({ json: { success: true, data, message: null, timestamp: '' } });
  });
  await page.goto('/admin/month-end');
  const table = page.getByTestId('month-end-table');
  await expect(table).toBeVisible();
  const box = await table.evaluate(t => {
    const scroller = t.parentElement as HTMLElement;
    const heads = [...t.querySelectorAll('thead th')].map(h => ({ text: (h.textContent ?? '').trim(), right: h.getBoundingClientRect().right }));
    return { scroll: scroller.scrollWidth, client: scroller.clientWidth, right: scroller.getBoundingClientRect().right, heads, width: window.innerWidth };
  });
  expect(box.scroll, JSON.stringify(box)).toBeLessThanOrEqual(box.client + 1);
  for (const h of ['Ödenecek', 'Borç']) {
    const head = box.heads.find(x => x.text === h);
    expect(head, h).toBeTruthy();
    expect(head!.right, h).toBeLessThanOrEqual(box.right + 1);
  }
  await expect(page.getByTestId('month-select').locator('option:checked')).toHaveText('Aralık 2026');
  await expect(page.getByRole('button', { name: 'Excel dökümü (CSV)' })).toBeVisible();
  await expect(page.getByText(/havayoluna ödenir/)).toBeVisible();
  await page.screenshot({ path: 'test-results-tabs/month-end-1366.png', fullPage: false });
});
