import { expect, test, type Page } from '@playwright/test';
import { phoneApiData } from './fixtures/phone-offers';

/**
 * Persona i6 (412 px phone, web): the flight card of the planner was wider than the screen, price and "2 seçenek"
 * lay outside and the flight could not be bought. No customer page may be wider than the window on a phone, and no
 * button or link may lie outside it. Browser only: every API call is answered here (a one-stop DUFFEL flight in two
 * cabins for the flight lists, empty answers elsewhere), no stack needed.
 */
const USER = { id: 'u-phone', firstName: 'Ayşe', lastName: 'Telefon', email: 'telefon@example.com', role: 'CUSTOMER', emailVerified: true };
const PLAN = {
  city: 'Antalya', adults: 2, childAges: [8, 5], hotel: { id: 'h-phone', name: 'Altın Martı Lara Beach', city: 'Antalya' },
  checkIn: '2027-01-31', checkOut: '2027-02-07', transport: 'FLIGHT', origin: { mode: 'FLIGHT', value: 'FRA', text: 'Frankfurt (FRA)', dest: 'AYT' },
};
const PAGES = [
  '/', '/hotels', '/hotels/h-phone', '/flights?from=FRA&to=AYT&date=2027-01-31&adults=2&childAges=8,5', '/plan/transport',
  '/bus', '/vehicles', '/turlar', '/cart', '/orders',
];

async function answerEverything(page: Page) {
  await page.route('**/api/**', route => {
    return route.fulfill({ json: { success: true, data: phoneApiData(route.request().url()), message: null, timestamp: '' } });
  });
  await page.route('https://assets.duffel.com/**', route => route.abort()); // the broken logo of the persona
}

/** Page wider than the window, and visible buttons or links that stick out of it. */
function overflow(page: Page) {
  return page.evaluate(() => {
    const w = window.innerWidth;
    const out = [...document.querySelectorAll('button, a[href], [role="button"]')].filter(el => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      if (r.width === 0 || r.height === 0 || s.visibility === 'hidden' || el.closest('[aria-hidden="true"], .sr-only')) return false;
      // inside a horizontal scroller on purpose (date strip, chips): fine when the scroller itself fits
      let p = el.parentElement;
      while (p) { const o = getComputedStyle(p).overflowX; if ((o === 'auto' || o === 'scroll') && p.getBoundingClientRect().right <= w + 1) return false; p = p.parentElement; }
      return r.right > w + 1 || r.left < -1;
    }).map(el => `${el.tagName} "${(el.textContent ?? '').trim().slice(0, 40)}"`);
    return { scroll: document.documentElement.scrollWidth, width: w, out };
  });
}

for (const width of [320, 360, 412]) {
  test(`no customer page is wider than a ${width} px phone`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width, height: 800 }, locale: 'tr-TR', timezoneId: 'Europe/Istanbul' });
    const page = await context.newPage();
    await answerEverything(page);
    await page.goto('/');
    await page.evaluate(({ u, plan }) => {
      sessionStorage.setItem('waylo_user', JSON.stringify(u)); sessionStorage.setItem('waylo_token', 'phone-a'); sessionStorage.setItem('waylo_refresh', 'phone-r');
      sessionStorage.setItem('waylo_plan', JSON.stringify(plan));
    }, { u: USER, plan: PLAN });
    const problems: string[] = [];
    for (const path of PAGES) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      await page.waitForTimeout(400);
      const r = await overflow(page);
      if (r.scroll > r.width || r.out.length) problems.push(`${path}: ${r.scroll}/${r.width} ${r.out.join(', ')}`);
    }
    expect(problems).toEqual([]);
    await context.close();
  });
}

test('zoom 200: the flight card of the planner fits and its options open', async ({ browser }) => {
  // zoom 200 on a 412 px phone is a 206 px wide CSS viewport
  const context = await browser.newContext({ viewport: { width: 206, height: 458 }, deviceScaleFactor: 2, locale: 'tr-TR', timezoneId: 'Europe/Istanbul' });
  const page = await context.newPage();
  await answerEverything(page);
  await page.goto('/');
  await page.evaluate(({ u, plan }) => {
    sessionStorage.setItem('waylo_user', JSON.stringify(u)); sessionStorage.setItem('waylo_token', 'phone-a'); sessionStorage.setItem('waylo_refresh', 'phone-r');
    sessionStorage.setItem('waylo_plan', JSON.stringify(plan));
  }, { u: USER, plan: PLAN });
  for (const path of ['/plan/transport', '/flights?from=FRA&to=AYT&date=2027-01-31&adults=2&childAges=8,5']) {
    await page.goto(path);
    const options = page.getByRole('button', { name: '2 seçenek' }).first();
    await expect(options).toBeVisible();
    await options.click(); // reachable: no timeout as in the persona's run
    await expect(page.getByTestId('flight-options').first()).toBeVisible();
    // the blocked airline logo leaves its code, no broken picture (c)
    await expect(page.getByTestId('airline-code').first()).toHaveText('LH');
    await expect(page.getByTestId('airline-logo')).toHaveCount(0);
    const r = await overflow(page);
    expect(`${path}: ${r.scroll}/${r.width} ${r.out.join(', ')}`).toBe(`${path}: ${r.width}/${r.width} `);
  }
  await context.close();
});
