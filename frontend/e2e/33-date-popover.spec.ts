import { expect, test, type Page } from '@playwright/test';
import { API } from './helpers';

// i4-cift 01.01.2027 (blocker): at 412 px the "Çıkış" calendar of the hotel page opened at the field's left edge and ran out
// of the window, Friday to Sunday could not be tapped. Every date field of the customer forms, at 360 and 412 px: each day
// of the open month lies inside the window, above the bottom bar, and is the element a tap at its centre hits.
// Read only: no sign-in, no order, nothing to clean up.

async function hotelPath(): Promise<string> {
  const r = await (await fetch(`${API}/api/hotels/search?city=Antalya`)).json() as { data?: { id: string }[] };
  const id = r.data?.[0]?.id;
  const d = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
  return id ? `/hotels/${id}?checkIn=${d(30)}&checkOut=${d(32)}&rooms=1&adults=2` : '/hotels';
}

async function checkAllDateFields(page: Page, width: number) {
  const fields = page.locator('button[aria-haspopup="dialog"]:has(span:text("calendar_month"))');
  await expect(fields.first()).toBeVisible();
  const count = await fields.count();
  for (let i = 0; i < count; i++) {
    const field = fields.nth(i);
    if (!(await field.isVisible()) || !(await field.isEnabled())) continue;
    await field.scrollIntoViewIfNeeded();
    await field.click();
    const dialog = page.getByRole('dialog').last();
    await expect(dialog).toBeVisible();
    const bad = await dialog.evaluate((d, w) => {
      const h = window.innerHeight;
      const bar = document.querySelector<HTMLElement>('[data-bottom-bar]');
      const inset = bar && bar.getBoundingClientRect().height > 0 ? h - bar.getBoundingClientRect().top : 0;
      const out: string[] = [];
      for (const b of Array.from(d.querySelectorAll<HTMLButtonElement>('[data-cal-day]:not(:disabled)'))) {
        const r = b.getBoundingClientRect();
        const inside = r.left >= 0 && r.right <= w && r.top >= 0 && r.bottom <= h - inset;
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        if (!inside || !(hit && (hit === b || b.contains(hit)))) out.push(`${b.dataset.calDay} ${Math.round(r.left)},${Math.round(r.top)} ${inside ? 'covered' : 'outside'}`);
      }
      return out;
    }, width);
    expect(bad, `field ${i} at ${width} px`).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
}

for (const width of [360, 412]) {
  test.describe(`date fields at ${width} px`, () => {
    test.use({ viewport: { width, height: 800 }, isMobile: true, hasTouch: true });

    test('hotel page: Giriş and Çıkış', async ({ page }) => {
      await page.goto(await hotelPath());
      await checkAllDateFields(page, width);
    });

    for (const path of ['/hotels', '/bus', '/vehicles']) {
      test(`search form ${path}`, async ({ page }) => {
        await page.goto(path);
        await page.waitForLoadState('networkidle');
        // a phone folds a search form into a summary button: open it
        const fold = page.locator('button[aria-controls$="-form"]').first();
        if (await fold.isVisible().catch(() => false)) await fold.click();
        await checkAllDateFields(page, width);
      });
    }
  });
}
