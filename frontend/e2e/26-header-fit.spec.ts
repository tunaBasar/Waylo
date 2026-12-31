import { expect, test, type Page } from '@playwright/test';
import { loadState, signIn } from './helpers';

// The customer header must fit from 1024 to 1920 px, signed in and out, in both languages, with the tour entry ("Tur")
// and a "9+" bell badge counted in: no two entries intersect, nothing wraps, nothing is cut or leaves the viewport.
const WIDTHS = [1024, 1280, 1366, 1440, 1920];

async function crowd(page: Page) {
  await page.evaluate(() => {
    const nav = document.querySelector('header nav[aria-label="Ürünler"], header nav[aria-label="Products"]');
    const last = nav?.lastElementChild as HTMLElement | undefined;
    if (nav && last && !nav.querySelector('[data-test-tour]')) {
      const tour = last.cloneNode(true) as HTMLElement;
      tour.setAttribute('data-test-tour', '1');
      tour.removeAttribute('aria-current');
      const text = Array.from(tour.childNodes).filter(n => n.nodeType === 3 || (n as HTMLElement).tagName === 'SPAN').pop() as HTMLElement | undefined;
      if (text) text.textContent = document.documentElement.lang === 'en' ? 'Tours' : 'Tur';
      nav.appendChild(tour);
    }
    const bell = document.querySelector('[data-testid="notification-bell-button"]');
    if (bell && !bell.querySelector('[data-test-badge]')) {
      const b = document.createElement('span');
      b.setAttribute('data-test-badge', '1');
      b.className = 'num absolute -right-0.5 -top-0.5 min-w-4 rounded-full bg-error px-1 text-center text-[10px] font-bold leading-4 text-on-error';
      b.textContent = '9+';
      bell.appendChild(b);
    }
  });
}

async function measure(page: Page) {
  return page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const entries = Array.from(document.querySelectorAll<HTMLElement>('header [data-header-entry]'))
      .filter(e => e.getClientRects().length > 0);
    const rects = entries.map(e => { const r = e.getBoundingClientRect(); return { name: (e.getAttribute('aria-label') || e.textContent || '').trim().slice(0, 24), l: r.left, r: r.right, t: r.top, b: r.bottom }; });
    const problems: string[] = [];
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i], b = rects[j];
        if (a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5) problems.push(`overlap: ${a.name} and ${b.name}`);
      }
    }
    const top = rects.length ? rects[0].t : 0;
    for (const r of rects) if (Math.abs(r.t - top) > 12) problems.push(`wraps: ${r.name} at ${r.t} instead of ${top}`);
    for (const r of rects) if (r.l < -0.5 || r.r > vw + 0.5) problems.push(`outside the viewport: ${r.name}`);
    for (const e of entries) if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'visible') problems.push(`cut: ${e.textContent}`);
    const header = document.querySelector('header')!;
    if (header.getBoundingClientRect().height > 70) problems.push(`header is ${header.getBoundingClientRect().height}px high`);
    if (document.documentElement.scrollWidth > vw) problems.push('page scrolls sideways');
    return { count: rects.length, problems };
  });
}

for (const lang of ['tr', 'en'] as const) {
  for (const signedIn of [true, false]) {
    test(`header fits 1024-1920 px (${lang}, ${signedIn ? 'signed in' : 'signed out'})`, async ({ page, context, baseURL }) => {
      if (signedIn) await signIn(context, loadState().customer);
      await context.addCookies([{ name: 'waylo_lang', value: lang, url: baseURL ?? 'http://localhost:3000' }]);
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 800 });
        await page.goto('/plan');
        await expect(page.locator('header nav').first()).toBeVisible();
        await crowd(page);
        const { count, problems } = await measure(page);
        expect(count, `${width} px: entries found`).toBeGreaterThan(signedIn ? 8 : 6);
        expect(problems, `${lang} ${signedIn ? 'in' : 'out'} at ${width} px`).toEqual([]);
      }
    });
  }
}
