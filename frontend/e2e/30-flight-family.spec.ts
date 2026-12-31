import { randomBytes } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { API, adminAccount, api, createTrackedUser, expectNoRawIcons, login, must, payTestOrder, psql, signIn, type Account } from './helpers';

// FLIGHT-CHILDREN-CONTRACT 8 (D124): a family buys one of Waylo's own flights on the web. A fresh INTERNAL flight
// (12 seats at 1.699,00 TL) and a throw-away customer; party 2 adults, child 8, child 15, infant 1 through the real party
// picker. The page, the cart and the order must show the same money: 2 x adult + 2 x childFare + fee per seated passenger.
// A child with an adult's birth date is stopped in the form, the cancel refunds the fares without the fee.
// Own clean-up in afterAll (the global teardown only finds orders of the fixture orgs).

const ADULT = 1699;
const suffix = randomBytes(3).toString('hex');
const fno = `WE${1000 + Math.floor(Math.random() * 9000)}`;
let customer: Account;
let day = '';
let childFare = 0;
let fee = 0;
const orderIds: string[] = [];

const kurus = (v: number) => Math.round(v * 100);
/** "₺6.142,50" -> 6142.5 (tr-TR money on the page). */
const amountOf = (s: string) => Number(s.replace(/[^\d,]/g, '').replace(',', '.'));
const trMoney = (v: number) => new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v);
/** A birth date `years` old on the travel day (half a year past the birthday). */
function bornAged(years: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCFullYear(d.getUTCFullYear() - years);
  d.setUTCDate(d.getUTCDate() - 180);
  return d.toISOString().slice(0, 10);
}
/** A checksum-valid invented T.C. number (same rule as the identity validator). */
function tckn(): string {
  const d = [1 + Math.floor(Math.random() * 9)];
  for (let i = 1; i < 9; i++) d.push(Math.floor(Math.random() * 10));
  const odd = d[0] + d[2] + d[4] + d[6] + d[8], even = d[1] + d[3] + d[5] + d[7];
  d.push(((odd * 7 - even) % 10 + 10) % 10);
  d.push(d.reduce((a, b) => a + b, 0) % 10);
  return d.join('');
}

test.beforeAll(async () => {
  test.setTimeout(120_000);
  customer = await createTrackedUser('flight-family', 'Ayşe');
  const admin = (await login(adminAccount())).token;
  const dep = new Date(Date.now() + 6 * 86_400_000);
  dep.setUTCHours(7, 30, 0, 0);
  const arr = new Date(dep.getTime() + 65 * 60_000);
  day = new Date(dep.getTime() + 3 * 3_600_000).toISOString().slice(0, 10); // Istanbul day
  await must('POST', '/api/flights', { flightNumber: fno, departureAirportCode: 'IST', arrivalAirportCode: 'ESB', airline: `Waylo E2E ${suffix}`,
    departureTime: dep.toISOString().replace(/\.\d+Z$/, 'Z'), arrivalTime: arr.toISOString().replace(/\.\d+Z$/, 'Z') }, admin);
  await must('POST', '/api/seat-inventory/seats/bulk', { flightNumber: fno, seatType: 'ECONOMY', price: ADULT, fromRow: 1, toRow: 2, letters: 'ABCDEF' }, admin);
  const offers = await api<{ flightNumber: string; childFare: number }[]>('GET', `/api/flight-offers?from=IST&to=ESB&date=${day}&adults=2&childAges=8,15&infantAges=1`);
  childFare = offers.data.find(o => o.flightNumber === fno)!.childFare;
  expect(childFare).toBe(1274.25); // 75 % of 1.699,00, HALF_UP to the kuruş
  const f = await (await fetch(`${API}/api/service-fees/FLIGHT`)).json() as { enabled?: boolean; amount?: number };
  fee = f.enabled ? Number(f.amount ?? 0) : 0;
});

test.afterAll(async () => {
  const ids = orderIds.length ? orderIds.map(x => `'${x}'`).join(',') : `'00000000-0000-0000-0000-000000000000'`;
  psql('payment_db', 'ALTER TABLE ledger_entries DISABLE TRIGGER trg_ledger_entries_no_update_delete');
  try {
    psql('payment_db', `DELETE FROM ledger_entries WHERE order_id IN (${ids})`);
    psql('payment_db', `DELETE FROM escrow_items WHERE order_id IN (${ids})`);
    psql('payment_db', `DELETE FROM payment_reconciliations WHERE order_id IN (${ids})`);
    psql('payment_db', `DELETE FROM share_item_allocations WHERE payment_intent_id IN (SELECT id FROM payment_intents WHERE order_id IN (${ids}))`);
    psql('payment_db', `DELETE FROM payment_checkout_sessions WHERE intent_id IN (SELECT id FROM payment_intents WHERE order_id IN (${ids}))`);
    psql('payment_db', `DELETE FROM payment_intents WHERE order_id IN (${ids})`);
  } finally {
    psql('payment_db', 'ALTER TABLE ledger_entries ENABLE TRIGGER trg_ledger_entries_no_update_delete');
  }
  for (const t of ['vouchers WHERE order_item_id IN (SELECT id FROM order_items WHERE order_id IN (IDS))', 'order_items WHERE order_id IN (IDS)',
    'order_legal_acceptances WHERE order_id IN (IDS)', 'order_invoices WHERE order_id IN (IDS)', 'orders WHERE id IN (IDS)']) {
    psql('package_booking_db', `DELETE FROM ${t.replace(/IDS/g, ids)}`);
  }
  psql('pricing_db', `DELETE FROM promo_reservations WHERE order_id IN (${ids})`);
  psql('crm_db', `DELETE FROM loyalty_transactions WHERE order_id IN (${ids})`);
  psql('flight_seat_inventory_db', `DELETE FROM seat_holds WHERE flight_number='${fno}'`);
  psql('flight_seat_inventory_db', `DELETE FROM flight_seats WHERE flight_number='${fno}'`);
  psql('flight_db', `DELETE FROM flights WHERE flight_number='${fno}'`);
  if (customer) {
    const cust = `SELECT id FROM customers WHERE email='${customer.email}'`;
    psql('crm_db', `DELETE FROM loyalty_transactions WHERE customer_id IN (${cust})`);
    psql('notification_db', `DELETE FROM notifications WHERE recipient='${customer.email}'`);
  }
});

/** The party picker of /flights: 2 adults, children 8 and 15, an infant of 1; the hint only once a child is chosen. */
async function pickFamily(page: Page) {
  // a phone folds the form of a URL search into a summary button: open it first
  const field = page.getByTestId('party-field');
  await page.waitForLoadState('networkidle');
  if (!(await field.isVisible())) await page.locator('button[aria-controls$="-form"]').first().click();
  await field.click();
  await expect(page.getByTestId('child-fare-hint')).toHaveCount(0);
  await page.getByRole('button', { name: 'Yetişkin (18 yaş ve üzeri), sayıyı artırın' }).click();
  await expect(page.getByTestId('child-fare-hint')).toHaveCount(0);
  await page.getByRole('button', { name: 'Çocuk (2-17 yaş), sayıyı artırın' }).click();
  await expect(page.getByTestId('child-fare-hint')).toBeVisible();
  await expect(page.getByTestId('child-fare-hint')).toContainText('%25 indirimli');
  await page.getByRole('button', { name: 'Çocuk (2-17 yaş), sayıyı artırın' }).click();
  await page.getByLabel('1. çocuğun yaşı').selectOption('8');
  await page.getByLabel('2. çocuğun yaşı').selectOption('15');
  await page.getByRole('button', { name: 'Bebek (0-2 yaş, kucakta), sayıyı artırın' }).click();
  await page.getByLabel('1. bebeğin yaşı').selectOption('1');
  await page.getByRole('button', { name: 'Tamam' }).click();
}

/** Total in the offer head and the breakdown lines; the lines must add up to the total to the kuruş. */
async function offerMoney(page: Page) {
  const lines = page.getByTestId('offer-fare-breakdown').locator('li');
  await expect(lines).toHaveCount(3);
  const texts = await lines.allInnerTexts();
  const head = page.locator('p.text-lg.font-bold.text-primary').first();
  const total = amountOf(await head.innerText());
  const adultLine = texts[0], childLine = texts[1];
  expect(adultLine).toContain('2 yetişkin');
  expect(childLine).toContain('2 çocuk');
  expect(texts[2]).toContain('1 bebek: kucakta ücretsiz');
  const each = (s: string) => amountOf(s.slice(s.indexOf(':') + 1));
  expect(kurus(each(adultLine)) * 2 + kurus(each(childLine)) * 2).toBe(kurus(total));
  return { total, adultEach: each(adultLine), childEach: each(childLine) };
}

test('family flight: picker hint, offer breakdown, form stops an adult as a child, cart, TEST pay, cancel refund', async ({ page, context }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1366, height: 900 });
  await signIn(context, customer);
  await page.goto(`/flights?from=IST&to=ESB&date=${day}&adults=1`);
  await pickFamily(page);
  await page.getByRole('button', { name: 'Uçuş Ara', exact: true }).click();
  await page.waitForURL(/childAges=8(%2C|,)15/);
  const group = page.getByTestId('flight-group').filter({ hasText: fno });
  await expect(group).toHaveCount(1);
  await group.locator('a[href*="/flights/offer"]').first().click();
  await page.waitForURL(/\/flights\/offer/);

  const expectFares = 2 * ADULT + 2 * childFare; // 5946.50
  const expectTotal = expectFares + 4 * fee;
  const shown = await offerMoney(page);
  expect(kurus(shown.total)).toBe(kurus(expectTotal));
  expect(kurus(shown.adultEach)).toBe(kurus(ADULT + fee));
  expect(kurus(shown.childEach)).toBe(kurus(childFare + fee));
  const paxForm = page.locator('form', { has: page.locator('fieldset') });
  await expect(paxForm).toContainText(trMoney(expectTotal));
  await expectNoRawIcons(page);

  // five passengers: two adults, two children with birth dates, the infant on the first adult's lap
  const cards = paxForm.locator('fieldset');
  await expect(cards).toHaveCount(5);
  const people = [['Ayşe', null], ['Mehmet', null], ['Can', bornAged(8)], ['Ece', bornAged(36)], ['Bebek', bornAged(1)]] as const;
  for (let i = 0; i < 5; i++) {
    const c = cards.nth(i);
    await c.getByLabel('Ad (kimlikteki gibi)', { exact: true }).fill(people[i][0]);
    await c.getByLabel('Soyad (kimlikteki gibi)', { exact: true }).fill('Çocukfiyat');
    await c.getByLabel(`${i + 1}. yolcu T.C. Kimlik No`).fill(tckn());
    if (people[i][1]) await c.getByLabel('Doğum tarihi').fill(people[i][1]!);
  }
  // the 4th passenger (child 15) has an adult's birth date: the form says why in Turkish, no raw error, no order
  const ordersBefore = psql('package_booking_db', `SELECT count(*) FROM orders o JOIN order_items i ON i.order_id=o.id WHERE i.description LIKE '%${fno}%'`);
  await page.getByRole('button', { name: 'Sepete ekle' }).click();
  const fourth = cards.nth(3);
  await expect(fourth.getByText('4. yolcu: doğum tarihi aramada yazdığınız yaşla (15) uyuşmuyor.')).toBeVisible();
  await expect(fourth.getByLabel('Doğum tarihi')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByText(/PASSENGER_AGE_MISMATCH|INVALID_|Bad Request|status code/)).toHaveCount(0);
  await expect(page).toHaveURL(/\/flights\/offer/);
  expect(psql('package_booking_db', `SELECT count(*) FROM orders o JOIN order_items i ON i.order_id=o.id WHERE i.description LIKE '%${fno}%'`)).toBe(ordersBefore);

  // the right birth date: into the cart at the same amount
  await fourth.getByLabel('Doğum tarihi').fill(bornAged(15));
  await expect(fourth.getByText(/uyuşmuyor|uymuyor/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Sepete ekle' }).click();
  await page.waitForURL(/\/cart/);
  await expect(page.locator('main')).toContainText(trMoney(expectTotal));
  await page.getByRole('button', { name: 'Sepeti satın al' }).click();

  await page.waitForURL(/\/orders\?created=/, { timeout: 60_000 });
  const orderId = new URL(page.url()).searchParams.get('created')!;
  orderIds.push(orderId);
  const card = page.locator(`[data-testid="order-card"][data-order-id="${orderId}"]`);
  await expect(card).toContainText(trMoney(expectTotal));
  const token = (await login(customer)).token;
  const o = await must<{ totalAmount: number; items: { grossAmount: number; unitAmount: number; vertical: string }[] }>('GET', `/api/orders/${orderId}`, undefined, token);
  expect(kurus(o.totalAmount)).toBe(kurus(shown.total)); // the page's amount is what the order costs
  const amounts = o.items.map(i => Number(i.grossAmount ?? i.unitAmount)).sort((a, b) => b - a);
  expect(amounts).toEqual([ADULT, ADULT, childFare, childFare]);

  await payTestOrder(card);
  await expect(card).toContainText('Onaylandı');
  await expect(card).toContainText(trMoney(expectTotal));
  await expectNoRawIcons(page);

  // cancel: the refund on the page is the fares without the service fee
  await card.getByTestId('cancel-button').click();
  const preview = card.getByTestId('refund-preview');
  await expect(preview).toContainText(trMoney(expectFares));
  await card.getByTestId('cancel-confirm-button').click();
  await expect(card).toContainText('İptal edildi');
  const after = await must<{ status: string; items: { refundAmount: number }[] }>('GET', `/api/orders/${orderId}`, undefined, token);
  expect(after.status).toBe('CANCELLED');
  expect(kurus(after.items.reduce((s, i) => s + Number(i.refundAmount ?? 0), 0))).toBe(kurus(expectFares));
  expect(psql('flight_seat_inventory_db', `SELECT count(*) FROM flight_seats WHERE flight_number='${fno}' AND is_available`)).toBe('12');
});

test('family flight at 390 px: hint and breakdown fit the phone, the lines still add up', async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(context, customer);
  await page.goto(`/flights?from=IST&to=ESB&date=${day}&adults=1`);
  await pickFamily(page);
  await page.getByRole('button', { name: 'Uçuş Ara', exact: true }).click();
  await page.waitForURL(/childAges=8(%2C|,)15/);
  await page.getByTestId('flight-group').filter({ hasText: fno }).locator('a[href*="/flights/offer"]').first().click();
  await page.waitForURL(/\/flights\/offer/);
  const shown = await offerMoney(page);
  expect(kurus(shown.total)).toBe(kurus(2 * ADULT + 2 * childFare + 4 * fee));
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  // no expectNoRawIcons here: at 390 px it flags the bottom tab bar (home, explore, ...) whose boxes are wider than
  // 1.8 em although the icons draw correctly (screenshot 01.01.2027); the 1366 px test runs the icon check
});
