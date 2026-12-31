import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { test, type Page } from '@playwright/test';
import { checker, collect, loadDict, recordData, type Finding } from '../../frontend/e2e/english-collect';
import { deleteOrders } from '../../frontend/e2e/helpers';

// English sweep of the app web build (DECISIONS-3112-CONTRACT 9.3, app half). Not a CI job; run by hand:
//   cd frontend && NODE_PATH=$PWD/node_modules npx playwright test -c ../mobile/e2e/sweep.config.ts
// Language English through the AsyncStorage key (localStorage on the web). Signed out every screen opens by URL; signed
// in the web build keeps tokens in memory only, so screens are opened by client-side navigation (history + popstate).
// Findings go to mobile/e2e-results/english-sweep.json and the console. A throw-away customer @walkthrough.dev is removed
// at the end.

const OUT = path.resolve(__dirname, '../e2e-results');
const dict = loadDict(path.resolve(__dirname, '../src/locales/en.json'));
const data = new Set<string>();
const ALLOWED = [
  /Türkiye/, /Türkçe/, /TÜRSAB/, /Waylo İşletme/, /Photo: .+/, /Muğla \/ Bodrum/, /Nevşehir \/ Cappadocia/,
  /İstanbul/, /İzmir/, /Muğla/, /Nevşehir/, /Antalya/, /Göreme/, /Ürgüp/, /Fethiye/, /Kaş/, /Çeşme/, /Uçhisar/,
];
const check = checker(dict, data, ALLOWED);
const TR_WORD = /\b(otel|oteller|gece|gecelik|yolcu|yolcular|koltuk|sefer|kisi|ara|sec|tamam|iptal|odeme|sepet|bilet|yetiskin|cocuk|bebek|adet|terminal(?:ler)?i|havalimani|ucus|arac|gun)\b/i;
const findings: Finding[] = [];
const psql = (db: string, sql: string) => execFileSync('docker', ['exec', 'waylo-postgres', 'psql', '-U', 'waylo', '-d', db, '-tAc', sql], { encoding: 'utf8' }).trim();
const API = 'http://localhost:8080';
const email = `app-sweep-${randomBytes(4).toString('hex')}@walkthrough.dev`;
const password = 'Sweep1' + randomBytes(12).toString('base64url');

async function settle(page: Page) {
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForTimeout(700);
}
async function sweep(page: Page, name: string) {
  await settle(page);
  const items = await collect(page);
  findings.push(...check.check(name, items));
  // Turkish words without Turkish letters ("6 otel", "2 yolcu") slip past the letter check
  for (const { where, text } of items) {
    if (data.has(text) || !TR_WORD.test(text)) continue;
    let rest = text;
    for (const d of [...data].sort((a, b) => b.length - a.length)) if (d.length >= 3 && rest.includes(d)) rest = rest.split(d).join(' ');
    if (TR_WORD.test(rest)) findings.push({ page: name, kind: 'turkish', where, text });
  }
  await page.screenshot({ path: path.join(OUT, `sweep-${name.replace(/[^\w-]+/g, '_')}.png`), fullPage: true }).catch(() => {});
}
/** Client-side navigation (keeps the in-memory login). */
async function nav(page: Page, url: string) {
  await page.evaluate(u => { window.history.pushState({}, '', u); window.dispatchEvent(new PopStateEvent('popstate')); }, url);
}
const vis = { visible: true } as const;
async function tap(page: Page, name: string | RegExp) {
  const b = page.getByRole('button', { name }).filter(vis).first();
  if (await b.count()) { await b.click().catch(() => {}); return true; }
  return false;
}

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  data.add(email);
  const r = await fetch(`${API}/api/auth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ firstName: 'Sweep', lastName: 'Walker', email, password }) });
  if (r.status >= 300) throw new Error(`register ${r.status}`);
  psql('auth_db', `UPDATE users SET email_verified = true WHERE email = '${email}'`);
  for (const s of ['Sweep', 'Walker', 'Sweep Walker', 'Mehmet Walker', 'Can Walker', 'Bebek Walker', 'Mehmet', 'Can', 'Bebek']) data.add(s);
});

test.afterAll(async () => {
  fs.writeFileSync(path.join(OUT, 'english-sweep.json'), JSON.stringify(findings, null, 1));
  const byText = new Map<string, Finding[]>();
  for (const f of findings) byText.set(`${f.kind}|${f.text}`, [...(byText.get(`${f.kind}|${f.text}`) ?? []), f]);
  console.log(`\n${byText.size} distinct findings (${findings.length} with pages):`);
  for (const [k, fs2] of byText) console.log(`  ${k}  <- ${[...new Set(fs2.map(f => f.page))].join(', ')}`);
  const q = `'${email}'`;
  const uid = psql('auth_db', `SELECT id FROM users WHERE email=${q}`);
  if (uid) deleteOrders(psql('package_booking_db', `SELECT string_agg(id::text, ',') FROM orders WHERE customer_id='${uid}'`).split(',').filter(Boolean));
  psql('crm_db', `DELETE FROM loyalty_transactions WHERE customer_id IN (SELECT id FROM customers WHERE email=${q})`);
  psql('crm_db', `DELETE FROM customers WHERE email=${q}`);
  psql('auth_db', `DELETE FROM refresh_tokens WHERE user_id IN (SELECT id FROM users WHERE email=${q})`);
  psql('auth_db', `DELETE FROM users WHERE email=${q}`);
  if (flightState.fno) {
    psql('flight_seat_inventory_db', `DELETE FROM seat_holds WHERE flight_number='${flightState.fno}'`);
    psql('flight_seat_inventory_db', `DELETE FROM flight_seats WHERE flight_number='${flightState.fno}'`);
    psql('flight_db', `DELETE FROM flights WHERE flight_number='${flightState.fno}'`);
  }
});

test('app in English: guest screens', async ({ page }) => {
  test.setTimeout(600_000);
  recordData(page, data);
  await page.addInitScript(() => localStorage.setItem('waylo_lang', 'en'));
  for (const route of ['/plan', '/hotels', '/flights', '/bus', '/cars', '/turlar', '/packages', '/cart', '/favourites', '/orders', '/profile',
    '/login', '/register', '/forgot', '/yardim', '/settings', '/kurumsal', '/price-alerts', '/travellers', '/support']) {
    await page.goto(route);
    await sweep(page, `guest${route}`);
  }
  // hotel search open, flight party picker with a child, bus and car forms opened
  await page.goto('/flights');
  await settle(page);
  if (await tap(page, /^Passengers|^Yolcular/)) {
    await tap(page, /Child.*increase|Çocuk.*artır/i);
    await sweep(page, 'guest/flights-party-child');
  }
  await page.goto('/hotels');
  await settle(page);
  await tap(page, /^City|^Şehir/);
  await sweep(page, 'guest/hotels-city-open');
});

test('app in English: signed-in screens', async ({ page }) => {
  test.setTimeout(900_000);
  recordData(page, data);
  await page.addInitScript(() => localStorage.setItem('waylo_lang', 'en'));
  await page.goto('/login');
  await settle(page);
  await page.getByLabel(/^(Email|E-posta)$/).filter(vis).first().fill(email);
  await page.getByLabel(/^(Password|Şifre)$/).filter(vis).first().fill(password);
  await page.getByRole('button', { name: /^(Sign in|Log in|Giriş yap)$/ }).filter(vis).last().click();
  await settle(page);
  await sweep(page, 'in/after-login');
  for (const route of ['/plan', '/hotels', '/flights', '/bus', '/cars', '/turlar', '/packages', '/cart', '/favourites', '/orders', '/profile',
    '/settings', '/travellers', '/price-alerts', '/support', '/support/new', '/notifications', '/friends', '/split-invitations', '/licence',
    '/reviews', '/yardim', '/kurumsal']) {
    await nav(page, route);
    await sweep(page, `in${route}`);
  }
  await step(page, 'flight family', () => flightFamily(page));
  await step(page, 'hotel', () => hotelFlow(page));
  await step(page, 'bus', () => busFlow(page));
  await step(page, 'car', () => carFlow(page));
  await step(page, 'tour', () => listFirst(page, '/turlar', 'tour'));
  await step(page, 'package', () => listFirst(page, '/packages', 'package'));
});

/** One flow; a failure is logged and the next flow still runs (the sweep wants coverage, not a verdict). */
async function step(page: Page, name: string, fn: () => Promise<void>) {
  try { await fn(); } catch (e) { console.log(`flow ${name} stopped: ${(e as Error).message.split('\n')[0]}`); await sweep(page, `${name}-stopped`); }
}

async function place(page: Page, label: string, text: string, pick: RegExp) {
  await page.getByRole('button', { name: new RegExp(`^${label}(: .+)?$`) }).filter(vis).first().click();
  await page.getByRole('textbox', { name: label, exact: true }).filter(vis).fill(text);
  await page.getByText(pick).filter(vis).first().click({ timeout: 15_000 });
}

const flightState = { fno: '' };

async function flightFamily(page: Page) {
  // own INTERNAL flight on the default departure day (today + 7, Istanbul) so the results are never empty
  const admin = await adminToken();
  const day = new Date(Date.now() + 7 * 86_400_000 + 3 * 3_600_000).toISOString().slice(0, 10);
  flightState.fno = `WS${1000 + Math.floor(Math.random() * 9000)}`;
  const dep = `${day}T08:30:00Z`, arr = `${day}T09:35:00Z`;
  await apiCall('POST', '/api/flights', { flightNumber: flightState.fno, departureAirportCode: 'IST', arrivalAirportCode: 'ESB', airline: 'Waylo Sweep Air', departureTime: dep, arrivalTime: arr }, admin);
  await apiCall('POST', '/api/seat-inventory/seats/bulk', { flightNumber: flightState.fno, seatType: 'ECONOMY', price: 1699, fromRow: 1, toRow: 2, letters: 'ABCDEF' }, admin);
  await nav(page, '/flights');
  await settle(page);
  await place(page, 'From', 'IST', /\(IST\)/);
  await place(page, 'To', 'ESB', /\(ESB\)/);
  await page.getByRole('button', { name: /^Passengers: / }).filter(vis).first().click();
  await page.getByRole('button', { name: /^Increase Adult/ }).filter(vis).first().click();
  await page.getByRole('button', { name: /^Increase Child/ }).filter(vis).first().click();
  await sweep(page, 'flight/party-child');
  await page.getByRole('radio', { name: /: 8$/ }).filter(vis).first().click().catch(() => {});
  await page.getByRole('button', { name: /^Increase Infant/ }).filter(vis).first().click();
  await page.getByRole('radio', { name: /: 1$/ }).filter(vis).last().click().catch(() => {});
  await sweep(page, 'flight/party-full');
  await tap(page, /^OK$/);
  await page.getByRole('button', { name: /^Search$/ }).filter(vis).first().click();
  await settle(page);
  await page.waitForTimeout(2000);
  await sweep(page, 'flight/results');
  const card = page.getByRole('button', { name: new RegExp(flightState.fno) }).filter(vis).first();
  await card.click();
  await settle(page);
  await sweep(page, 'flight/option-rows');
  // the card opened the offer page: fill the five passengers, one child with an adult's birth date first
  const travel = new Date(`${day}T12:00:00Z`);
  const born = (years: number) => { const d = new Date(travel); d.setUTCFullYear(d.getUTCFullYear() - years); d.setUTCDate(d.getUTCDate() - 180); return d.toISOString().slice(0, 10); };
  const people: [string, number | null][] = [['Sweep', null], ['Mehmet', null], ['Can', 36], ['Bebek', 1]];
  for (let i = 0; i < people.length; i++) {
    const n = i + 1;
    await page.getByRole('textbox', { name: `Passenger ${n} first name` }).fill(people[i][0]).catch(() => {});
    await page.getByRole('textbox', { name: `Passenger ${n} last name` }).fill('Walker').catch(() => {});
    await page.getByRole('textbox', { name: new RegExp(`^Passenger ${n}.*(ID|T\\.C)`) }).first().fill(tckn()).catch(() => {});
    if (people[i][1] !== null) await page.getByRole('textbox', { name: `Passenger ${n} date of birth` }).fill(born(people[i][1]!)).catch(() => {});
  }
  await sweep(page, 'flight/offer-wrong-birth');
  await page.getByRole('textbox', { name: 'Passenger 3 date of birth' }).fill(born(8));
  await sweep(page, 'flight/offer-filled');
  await page.getByText(/^Add to cart$/).filter(vis).first().click();
  await settle(page);
  await sweep(page, 'flight/after-add');
  await nav(page, '/cart');
  await sweep(page, 'cart/flight');
  await page.getByText(/^Place order$/).filter(vis).first().click();
  await settle(page);
  await page.waitForTimeout(2000);
  await sweep(page, 'order/created');
  const box = page.getByRole('checkbox').filter(vis).first();
  if (await box.count()) { await box.click().catch(() => {}); await page.waitForTimeout(1500); }
  await sweep(page, 'order/payment-panel');
  const pay = page.getByText(/TEST/).filter(vis).first();
  if (await pay.count()) { await pay.click().catch(() => {}); await settle(page); await page.waitForTimeout(2000); await sweep(page, 'order/paid'); }
  const cancel = page.getByText(/^Cancel (order|booking)/).filter(vis).first();
  if (await cancel.count()) { await cancel.click(); await settle(page); await sweep(page, 'order/cancel-dialog'); }
  const split = page.getByText(/split|Split/).filter(vis).first();
  if (await split.count()) { await split.click().catch(() => {}); await settle(page); await sweep(page, 'order/split'); }
}

async function hotelFlow(page: Page) {
  await nav(page, '/hotels');
  await settle(page);
  await place(page, 'City', 'Bodrum', /^\d+ (hotels?|otel)$/);
  await tap(page, /^Show hotels$/);
  await settle(page);
  await sweep(page, 'hotel/results');
  const first = page.getByRole('button', { name: /night|from/i }).filter(vis).first();
  await first.click();
  await settle(page);
  await sweep(page, 'hotel/detail');
  await tap(page, /^(Select|Choose)$/);
  await settle(page);
  await sweep(page, 'hotel/quote');
}

async function busFlow(page: Page) {
  await nav(page, '/bus');
  await settle(page);
  await place(page, 'From', 'Ankara', /^\d+ (terminals?|terminal)$/);
  await place(page, 'To', 'Antalya', /^\d+ (terminals?|terminal)$/);
  await tap(page, /^Search/);
  await settle(page);
  await page.waitForTimeout(1500);
  await sweep(page, 'bus/results');
  await page.getByRole('button', { name: /seat|TRY|₺/i }).filter(vis).first().click();
  await settle(page);
  await sweep(page, 'bus/trip');
  await page.getByRole('button', { name: /^Seat \d+|^\d+, /i }).filter(vis).first().click().catch(() => {});
  await sweep(page, 'bus/seat-chosen');
  await tap(page, /^(Continue|Passenger)/);
  await sweep(page, 'bus/passenger-form');
}

async function carFlow(page: Page) {
  await nav(page, '/cars');
  await settle(page);
  await sweep(page, 'car/form');
  await tap(page, /^Search/);
  await settle(page);
  await sweep(page, 'car/results-or-errors');
}

async function listFirst(page: Page, route: string, name: string) {
  await nav(page, route);
  await settle(page);
  await sweep(page, `${name}/list`);
  const links = page.getByRole('link').filter(vis);
  const buttons = page.getByRole('button', { name: /₺|TRY|day|night|per person/i }).filter(vis);
  if (await buttons.count()) await buttons.first().click(); else if (await links.count()) await links.first().click();
  await settle(page);
  await sweep(page, `${name}/detail`);
}

/** A checksum-valid invented T.C. number. */
function tckn(): string {
  const d = [1 + Math.floor(Math.random() * 9)];
  for (let i = 1; i < 9; i++) d.push(Math.floor(Math.random() * 10));
  const odd = d[0] + d[2] + d[4] + d[6] + d[8], even = d[1] + d[3] + d[5] + d[7];
  d.push(((odd * 7 - even) % 10 + 10) % 10);
  d.push(d.reduce((a, b) => a + b, 0) % 10);
  return d.join('');
}

async function adminToken(): Promise<string> {
  const env = fs.readFileSync(path.resolve(__dirname, '../../.env'), 'utf8');
  const val = (k: string) => (env.match(new RegExp(`^${k}=(.*)$`, 'm'))?.[1] ?? '').trim().replace(/^['"]|['"]$/g, '');
  const r = await apiCall('POST', '/api/auth/login', { email: val('WAYLO_BOOTSTRAP_ADMIN_EMAIL'), password: val('WAYLO_BOOTSTRAP_ADMIN_PASSWORD') });
  return r.token as string;
}

async function apiCall(method: string, p: string, body?: unknown, token?: string) {
  const r = await fetch(API + p, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (r.status >= 300) throw new Error(`${method} ${p} -> ${r.status}`);
  return (j.data ?? j) as Record<string, unknown>;
}
