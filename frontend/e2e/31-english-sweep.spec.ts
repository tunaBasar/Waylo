import { expect, test, type Locator, type Page } from '@playwright/test';
import { checker, collect, loadDict, recordData, type Finding } from './english-collect';
import { loadState, signIn } from './helpers';

// DECISIONS-3112-CONTRACT 9.3: every customer page in English (cookie waylo_lang=en), signed out and signed in, including
// texts that appear late (suggestion lists, date pickers, bus seat form, hotel quote, cart, orders, empty and error states).
// A finding is (a) a text that is a Turkish key of en.json with another English value, placeholders included, or
// (b) a text with a Turkish letter that is not data. Data = every string of the API responses (english-collect.ts).

/** Allowed Turkish in English pages, each with its reason. */
const ALLOWED: RegExp[] = [
  /Waylo İşletme/, // brand of the business side
  /Türkçe/, // the language option is written in its own language
  /TÜRSAB/, // the travel agency association, a proper name
  /Türkiye/, // the country's own English name in addresses
  /Muğla|Nevşehir/, // province names in the home destination cards (code constants, proper names)
  /Photo: [^·]+ · CC [^·]+ · Wikimedia Commons/, // photo credit with the photographer's name
  /Sa/, // English weekday "Sa" (Saturday) in the date picker, also a Turkish key ("Salı")
];

const LEGAL = ['gizlilik', 'kullanim-kosullari', 'on-bilgilendirme', 'mesafeli-satis', 'iptal-iade', 'cerezler', 'hakkimizda', 'iletisim', 'paket-tur'];
const PUBLIC = ['/', '/hotels', '/flights', '/bus', '/vehicles', '/turlar', '/paketler', '/plan', '/yardim', '/yasal', '/kurumsal',
  '/login', '/register', '/forgot-password', '/reset-password', '/verify', '/verify-email-sent', '/bus/yolcu-aydinlatma',
  '/ucus/yolcu-aydinlatma', '/sayfa-yok-404', ...LEGAL.map(s => `/yasal/${s}`)];
const SIGNED_IN = ['/', '/cart', '/orders', '/favourites', '/friends', '/price-alerts', '/profile', '/profile/travellers', '/rentals',
  '/settings', '/split-invitations', '/support', '/kurumsal/talepler', '/plan/transport', '/plan/car', '/plan/trip', '/odeme/sonuc'];

const OWN_TRANSPORT = /I will travel on my own/;
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

function sweeper(page: Page) {
  const data = new Set<string>();
  recordData(page, data);
  const c = checker(loadDict(), data, ALLOWED);
  const found: Finding[] = [];
  const snap = async (name: string) => {
    await page.waitForTimeout(800);
    // the collector skips lang="tr" blocks: a page that fell back to Turkish as a whole must fail here
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    found.push(...c.check(name, await collect(page)));
  };
  const go = async (path: string) => { await page.goto(path); await page.waitForTimeout(2000); await snap(path); };
  /** Opens the suggestion list of every visible place field. */
  const typeahead = async (name: string, word: string) => {
    const inputs = page.locator('input[role="combobox"]');
    for (let i = 0; i < await inputs.count(); i++) {
      const el = inputs.nth(i);
      if (!(await el.isVisible())) continue;
      await el.fill('');
      await el.pressSequentially(word, { delay: 50 });
      await page.waitForTimeout(1500);
      await snap(`${name} suggestions ${i}`);
      await el.fill('');
      await page.keyboard.press('Escape');
    }
  };
  const datePickers = async (name: string) => {
    const buttons = page.getByRole('button', { name: /^(date|check-in|check-out|pick-up date|return date):/i });
    for (let i = 0; i < Math.min(await buttons.count(), 2); i++) {
      if (!(await buttons.nth(i).isVisible())) continue;
      await buttons.nth(i).click();
      await snap(`${name} date picker ${i}`);
      await page.keyboard.press('Escape');
    }
  };
  return { data, found, snap, go, typeahead, datePickers };
}

/** helpers.pickDate with the English labels of the calendar dialog. */
async function pickDateEn(page: Page, field: Locator, iso: string) {
  await field.click();
  const dialog = page.getByRole('dialog');
  const [year, month] = iso.split('-');
  await dialog.getByLabel('Year').selectOption(year);
  await dialog.getByLabel('Month', { exact: true }).selectOption(String(Number(month)));
  await dialog.locator(`[data-cal-day="${iso}"]`).click();
  await expect(dialog).toHaveCount(0);
}

const report = (found: Finding[]) => found.map(f => `${f.page} [${f.kind}] ${f.where}: ${f.text.slice(0, 160)}`).join('\n');

test.describe('english sweep', () => {
  test.beforeEach(async ({ context, baseURL }) => {
    await context.addCookies([{ name: 'waylo_lang', value: 'en', url: baseURL ?? 'http://localhost:3000' }]);
  });

  test('signed out: every public page, suggestion lists, date pickers and sign-in errors are English', async ({ page }) => {
    test.setTimeout(420_000);
    const s = sweeper(page);
    for (const path of PUBLIC) await s.go(path);
    // 9.4: the binding Turkish texts say so in English
    for (const path of ['/bus/yolcu-aydinlatma', '/ucus/yolcu-aydinlatma']) {
      await page.goto(path);
      await expect(page.getByText('The Turkish text is binding.')).toBeVisible();
    }
    await page.goto(`/yasal/${LEGAL[0]}`);
    await expect(page.getByTestId('legal-binding-note')).toBeVisible();

    await s.go('/');
    for (const tab of ['plan', 'flights', 'hotels', 'bus', 'vehicles']) {
      await page.locator(`#home-tab-${tab}`).click();
      await s.snap(`/ tab ${tab}`);
      await s.typeahead(`/ ${tab}`, tab === 'flights' ? 'ist' : 'an');
      await s.datePickers(`/ ${tab}`);
    }
    await s.go('/flights');
    await s.typeahead('/flights', 'ist');
    await s.datePickers('/flights');
    await s.go('/hotels');
    await s.typeahead('/hotels', 'an');
    await s.datePickers('/hotels');

    await s.go('/login');
    await page.getByLabel('Email').fill('nobody@walkthrough.dev');
    await page.getByLabel('Password', { exact: true }).fill('Wrong-password-1');
    await page.getByRole('button', { name: /^sign in$/i }).click();
    await expect(page.getByRole('alert').first()).toBeVisible();
    await s.snap('/login wrong password');
    expect(s.found, report(s.found)).toEqual([]);
  });

  test('signed in: account pages, bus seat form, hotel, tour, cart and orders are English', async ({ page, context }) => {
    test.setTimeout(420_000);
    const st = loadState();
    await signIn(context, st.customer);
    const s = sweeper(page);
    for (const path of SIGNED_IN) await s.go(path);

    // the fixture hotel: search, detail, quote, cart, order with its payment panel (the order is removed by the teardown)
    await s.go('/hotels');
    await page.getByPlaceholder('Enter a city').fill(st.hotelCity);
    await page.getByRole('option', { name: st.hotelCity, exact: true }).click();
    await pickDateEn(page, page.getByRole('button', { name: /^Check-in: / }), st.checkIn);
    await pickDateEn(page, page.getByRole('button', { name: /^Check-out: / }), st.checkOut);
    await page.getByRole('spinbutton').nth(1).fill('2');
    await page.getByRole('button', { name: 'Search' }).first().click();
    await page.getByRole('link', { name: new RegExp(st.hotelName) }).click();
    await expect(page.getByTestId('room-group').first()).toBeVisible();
    await s.snap('/hotels/[id]');
    await s.datePickers('/hotels/[id]');
    await page.getByRole('button', { name: /^Choose: / }).first().click();
    await page.waitForURL(/\/quotes\//);
    await s.snap('/quotes/[id]');
    await page.getByRole('button', { name: 'Choose transport' }).click();
    await page.waitForURL(/\/plan\/transport/);
    await s.snap('/plan/transport after the quote');
    await page.getByRole('button', { name: OWN_TRANSPORT }).click();
    await s.snap('/plan/transport own transport');
    await page.getByRole('link', { name: 'Go to cart' }).click();
    await page.waitForURL(/\/cart/);
    await s.snap('/cart with a hotel');
    await page.getByRole('button', { name: 'Buy the cart' }).click();
    await page.waitForURL(/\/orders\?created=/);
    await s.snap('/orders payment panel');
    const orderId = new URL(page.url()).searchParams.get('created')!;
    const card = page.locator(`[data-testid="order-card"][data-order-id="${orderId}"]`);
    await card.getByRole('checkbox').first().click().catch(() => {});
    await s.snap('/orders payment panel accepted');

    // bus: seat map, gender, a seat and the passenger form with its errors (demo network; skipped when there is no trip)
    let busFound = false;
    for (let d = 1; d < 8 && !busFound; d++) {
      await page.goto(`/bus?from=${encodeURIComponent('İstanbul')}&to=Ankara&date=${day(d)}`);
      busFound = await page.getByRole('button', { name: 'Choose a seat' }).first().isVisible({ timeout: 6000 }).catch(() => false);
    }
    if (busFound) {
      await s.snap('/bus results');
      await page.getByRole('button', { name: 'Choose a seat' }).first().click();
      await s.snap('/bus seat map');
      await page.getByLabel('Male', { exact: true }).first().check();
      await page.locator('button[aria-label^="Seat"][aria-label*="free"]').first().click();
      await s.snap('/bus passenger form');
      // o3: the button stays pressable; a press names the first missing thing (the name of seat N)
      await page.getByRole('button', { name: 'Add to cart' }).first().click();
      await expect(page.getByTestId('bus-buy-missing')).toContainText('enter the first and last name');
      const id = page.getByPlaceholder('Turkish ID No.').first();
      await id.fill('123');
      await id.blur();
      await s.snap('/bus passenger errors');
    } else test.info().annotations.push({ type: 'skipped step', description: 'no İstanbul-Ankara bus trip in the next week' });

    // tour page with a departure, when the demo has one
    await page.goto('/turlar');
    await page.waitForTimeout(2000);
    const tour = page.locator('a[href^="/turlar/"]').first();
    if (await tour.isVisible().catch(() => false)) {
      await tour.click();
      await page.waitForURL(/\/turlar\/./);
      await s.snap('/turlar/[id]');
    }

    // orders: open the cancel preview and the split dialog of the first order that offers them
    await s.go('/orders');
    for (const name of [/^cancel/i, /split/i]) {
      const b = page.getByRole('button', { name }).filter({ visible: true }).first();
      if (await b.isVisible().catch(() => false)) {
        await b.click();
        await s.snap(`/orders ${name.source}`);
        await page.keyboard.press('Escape');
      }
    }
    expect(s.found, report(s.found)).toEqual([]);
  });
});
