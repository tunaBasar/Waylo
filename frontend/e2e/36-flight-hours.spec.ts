import { randomBytes } from 'node:crypto';
import { expect, test, type Browser } from '@playwright/test';
import { adminAccount, createTrackedUser, deleteOrders, loadState, login, must, patchState, payTestOrder, psql, signIn, type Account } from './helpers';

// 01.01.2027: the web showed flight hours in UTC from 10:14 to 11:32. Flight hours are Istanbul wall clock everywhere and
// must not follow the browser's zone. (1) The known own flight WD20127037 IST - AYT: the list shows the hour of its
// schedule. (2) A fresh own flight at 06:30 Istanbul (03:30 UTC) is bought in the zones Europe/Istanbul and
// Europe/Berlin: list, offer page, cart, order, e-ticket (order card voucher) and the booking document say 06:30 / 07:55
// and never the UTC (03:30) or Berlin (04:30) hour. Clean-up: orders, seats and the fixture flight in afterAll.

const suffix = randomBytes(3).toString('hex');
const fno = `WH${1000 + Math.floor(Math.random() * 9000)}`;
const DEP = '06:30';
const ARR = '07:55';
const WRONG = ['03:30', '04:30', '04:55', '05:55']; // UTC and Berlin hours of the same instants
const ZONES = ['Europe/Istanbul', 'Europe/Berlin'] as const;
let day = '';
let customer: Account;
const orderIds: string[] = [];

/** An invented T.C. number with a valid checksum (same rule as the identity validator). */
function tckn(): string {
  const d = [1 + Math.floor(Math.random() * 9)];
  for (let i = 1; i < 9; i++) d.push(Math.floor(Math.random() * 10));
  const odd = d[0] + d[2] + d[4] + d[6] + d[8], even = d[1] + d[3] + d[5] + d[7];
  d.push(((odd * 7 - even) % 10 + 10) % 10);
  d.push(d.reduce((a, b) => a + b, 0) % 10);
  return d.join('');
}

/** List, offer and cart show only the flight's own hours: none of the UTC or Berlin hours may appear. */
async function hoursRight(text: string | null, where: string, wrong: readonly string[] = WRONG) {
  expect(text ?? '', `${where}: departure ${DEP}`).toContain(DEP);
  for (const w of wrong) expect(text ?? '', `${where}: no ${w}`).not.toContain(w);
}
/**
 * Order, e-ticket and document carry more times: the voucher opens 3 h before departure and closes 1 h after (03:30 - 07:30
 * Istanbul, VoucherService), the free cancel until 06:30 the day before. So there the exact lines are checked: the flight
 * line "dd.MM.yyyy 06:30", arrival 07:55, the window in Istanbul and none of their UTC hours (03:30 as the departure,
 * 00:30 as the window start, 04:55 as the arrival).
 */
function exactLines(text: string | null, where: string) {
  const t = text ?? '';
  const d = day.split('-').reverse().join('.');
  expect(t, `${where}: flight line`).toContain(`${d} 06:30`);
  expect(t, `${where}: departure not in UTC`).not.toContain(`${d} 03:30, koltuk`);
  expect(t, `${where}: voucher window not in UTC`).not.toContain(`${d} 00:30`);
  expect(t, `${where}: arrival not in UTC`).not.toContain('04:55');
}

test.beforeAll(async () => {
  test.setTimeout(120_000);
  customer = await createTrackedUser('flight-hours', 'Saat');
  const admin = (await login(adminAccount())).token;
  const base = new Date(Date.now() + 7 * 86_400_000);
  day = base.toISOString().slice(0, 10);
  const dep = `${day}T03:30:00Z`; // 06:30 Istanbul
  const arr = `${day}T04:55:00Z`; // 07:55 Istanbul
  await must('POST', '/api/flights', { flightNumber: fno, departureAirportCode: 'IST', arrivalAirportCode: 'AYT', airline: `Waylo E2E ${suffix}`,
    departureTime: dep, arrivalTime: arr }, admin);
  await must('POST', '/api/seat-inventory/seats/bulk', { flightNumber: fno, seatType: 'ECONOMY', price: 999, fromRow: 1, toRow: 1, letters: 'ABCDEF' }, admin);
});

test.afterAll(async () => {
  deleteOrders(orderIds);
  psql('flight_seat_inventory_db', `DELETE FROM seat_holds WHERE flight_number='${fno}'`);
  psql('flight_seat_inventory_db', `DELETE FROM flight_seats WHERE flight_number='${fno}'`);
  psql('flight_db', `DELETE FROM flights WHERE flight_number='${fno}'`);
  if (customer) psql('notification_db', `DELETE FROM notifications WHERE recipient='${customer.email}'`);
});

async function inZone(browser: Browser, timezoneId: string) {
  const context = await browser.newContext({ timezoneId, locale: 'tr-TR' });
  const page = await context.newPage();
  return { context, page };
}

for (const zone of ZONES) {
  test(`known flight WD20127037: the list shows its schedule hour (${zone})`, async ({ browser }) => {
    const row = psql('flight_db', "SELECT to_char(f.departure_time + interval '3 hours', 'YYYY-MM-DD'), to_char(s.departure_time, 'HH24:MI') "
      + "FROM flights f JOIN flight_schedules s ON s.id = f.schedule_id WHERE f.flight_number = 'WD20127037' ORDER BY f.departure_time LIMIT 1");
    test.skip(!row, 'WD20127037 is not in this database');
    const [date, hour] = row.split('|');
    const { context, page } = await inZone(browser, zone);
    try {
      await page.goto(`/flights?from=IST&to=AYT&date=${date}&adults=1`);
      const group = page.getByTestId('flight-group').filter({ hasText: 'WD20127037' });
      await expect(group.first()).toBeVisible({ timeout: 30_000 });
      await expect(group.first()).toContainText(hour);
    } finally { await context.close(); }
  });

  test(`own flight at 06:30 Istanbul: list, offer, cart, order, e-ticket and document say 06:30 (${zone})`, async ({ browser }) => {
    test.setTimeout(240_000);
    const { context, page } = await inZone(browser, zone);
    try {
      await signIn(context, customer);
      await page.goto(`/flights?from=IST&to=AYT&date=${day}&adults=1`);
      const group = page.getByTestId('flight-group').filter({ hasText: fno });
      await expect(group).toHaveCount(1, { timeout: 30_000 });
      await hoursRight(await group.textContent(), 'list');
      await expect(group).toContainText(ARR);

      await group.locator('a[href*="/flights/offer"]').first().click();
      await page.waitForURL(/\/flights\/offer/);
      // the offer page renders its own main (the search form may still be mounted a moment): read the one with the flight
      const offerMain = page.locator('main').filter({ hasText: fno }).last();
      await expect(offerMain).toContainText(DEP);
      await hoursRight(await offerMain.textContent(), 'offer page');
      // the arrival hour the offer page shows (arrival airport's own time) is the one the order card must say later
      const offerArrival = /Varış[^0-9]*(?:\d{1,2} \S+ \d{4} )?(\d{2}:\d{2})/.exec((await offerMain.textContent()) ?? '')?.[1];
      expect(offerArrival, 'offer page: arrival hour').toBe(ARR);

      const card0 = page.locator('form', { has: page.locator('fieldset') }).locator('fieldset').first();
      await card0.getByLabel('Ad (kimlikteki gibi)', { exact: true }).fill('Saat');
      await card0.getByLabel('Soyad (kimlikteki gibi)', { exact: true }).fill('Dilimi');
      await card0.getByLabel('1. yolcu T.C. Kimlik No').fill(tckn());
      await page.getByRole('button', { name: 'Sepete ekle' }).click();
      await page.waitForURL(/\/cart/);
      await expect(page.locator('main')).toContainText(fno);
      // dff418b4: the cart line says the departure airport's day (no hour); it must be the Istanbul day and no wrong hour
      const cartText = await page.locator('main').textContent();
      expect(cartText ?? '', 'cart: the Istanbul day').toContain(day.split('-').reverse().join('.'));
      for (const w of WRONG) expect(cartText ?? '', `cart: no ${w}`).not.toContain(w);

      await page.getByRole('button', { name: 'Sepeti satın al' }).click();
      await page.waitForURL(/\/orders\?created=/, { timeout: 60_000 });
      const orderId = new URL(page.url()).searchParams.get('created')!;
      orderIds.push(orderId);
      patchState({ orderIds: [...loadState().orderIds, orderId] });
      const card = page.locator(`[data-testid="order-card"][data-order-id="${orderId}"]`);
      exactLines(await card.textContent(), 'order (unpaid)');
      await payTestOrder(card);
      await expect(card).toContainText('Onaylandı');
      // the e-ticket of an own flight is the voucher on the order card (QR, valid window, the flight line)
      await expect(card.getByAltText(/^Karekod: /)).toBeVisible();
      exactLines(await card.textContent(), 'order with e-ticket');
      // the order card line 'Varış HH:mm' equals the offer page's arrival hour
      await expect(card.getByTestId('item-travel-time')).toContainText(`Varış ${offerArrival}`);
      await expect(card).toContainText(`${day.split('-').reverse().join('.')} 03:30 - ${day.split('-').reverse().join('.')} 07:30`); // window in Istanbul

      await page.goto(`/orders/${orderId}/belge`);
      const doc = page.getByTestId('booking-doc');
      await expect(doc).toContainText(fno);
      exactLines(await doc.textContent(), 'booking document');
    } finally { await context.close(); }
  });
}

// A flight with a stop never says "Aktarmasız" on the order card. The sandbox has no stable flight with a stop, so the
// order answer of a real paid own-flight order is changed in the browser: two segments IST-ESB-AYT (the card reads them).
test('order card: a flight with a stop does not say Aktarmasız (mocked second segment)', async ({ browser }) => {
  test.setTimeout(120_000);
  const token = (await login(customer)).token;
  const mine = await must<{ id: string; status: string; items: { vertical: string; flight?: { flightNumber?: string } | null }[] }[]>('GET', '/api/orders', undefined, token)
    .then(l => (Array.isArray(l) ? l : (l as unknown as { content: never[] }).content ?? []));
  const order = mine.find(o => o.status === 'CONFIRMED' && o.items.some(i => i.vertical === 'FLIGHT' && i.flight?.flightNumber === fno));
  test.skip(!order, 'no paid order of the fixture flight (the purchase test did not run)');
  const { context, page } = await inZone(browser, 'Europe/Istanbul');
  try {
    await signIn(context, customer);
    const stop = (f: Record<string, unknown>) => ({
      ...f,
      segments: [
        // the DuffelSegment shape of the order answer (lib/flight-duffel.ts)
        { flightNumber: fno, carrierName: 'Waylo E2E', departureAirport: 'IST', arrivalAirport: 'ESB', departureTime: `${day}T03:30:00Z`,
          arrivalTime: `${day}T04:20:00Z`, departureLocal: `${day}T06:30:00`, arrivalLocal: `${day}T07:20:00` },
        { flightNumber: fno, carrierName: 'Waylo E2E', departureAirport: 'ESB', arrivalAirport: 'AYT', departureTime: `${day}T04:50:00Z`,
          arrivalTime: `${day}T04:55:00Z`, departureLocal: `${day}T07:50:00`, arrivalLocal: `${day}T07:55:00` },
      ],
    });
    await page.route('**/api/orders**', async route => {
      if (route.request().method() !== 'GET') return route.continue();
      const res = await route.fetch();
      const body = await res.json() as { data?: unknown };
      const touch = (o: { id?: string; items?: { vertical: string; flight?: Record<string, unknown> | null }[] }) => {
        if (o?.id !== order!.id) return o;
        return { ...o, items: (o.items ?? []).map(i => (i.vertical === 'FLIGHT' && i.flight ? { ...i, flight: stop(i.flight) } : i)) };
      };
      const d = body.data as unknown;
      const patched = Array.isArray(d) ? d.map(touch) : d && typeof d === 'object' && 'content' in (d as object)
        ? { ...(d as object), content: ((d as { content: unknown[] }).content).map(x => touch(x as never)) } : touch(d as never);
      await route.fulfill({ response: res, json: { ...body, data: patched } });
    });
    await page.goto(`/orders#order-${order!.id}`);
    const card = page.locator(`[data-testid="order-card"][data-order-id="${order!.id}"]`);
    await expect(card).toContainText(fno);
    const line = card.getByTestId('item-travel-time');
    await expect(line).toBeVisible();
    await expect(line, 'a flight with a stop is not "Aktarmasız"').not.toContainText('Aktarmasız');
  } finally { await context.close(); }
});
