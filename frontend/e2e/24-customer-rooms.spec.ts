import { randomBytes } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { adminAccount, api, ensureHotelDocuments, expectNoRawIcons, isoDate, loadState, login, must, addPublicationPhotos } from './helpers';

// PERSONA-FIXES 13: a group of six adults in the planner. The global fixture room takes two adults, so this spec
// publishes its own hotel (own city, same fixture organisation, so the teardown removes it) with a room for three
// adults: six adults need two rooms with three each, one room cannot take them (roomsNeeded 2).
const suffix = randomBytes(3).toString('hex');
const city = `E2EGrp${suffix}`;
const hotelName = `E2E Grup Otel ${suffix}`;
const roomName = `E2E Aile ${suffix}`;
const nightIn = isoDate(62);
const nightOut = isoDate(63);
const checkOut = isoDate(64);
let hotelId = '';

const money = (n: number) => new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY' }).format(n).replace(/\u00a0/g, ' ');
const flat = (s: string) => s.replace(/\u00a0/g, ' ');

async function offerTotal(rooms: number, adults: number) {
  const r = await api<{ offers: { totalAmount: number }[]; emptyReason?: { code: string; roomsNeeded?: number | null } | null }>(
    'GET', `/api/hotels/${hotelId}/availability?checkIn=${nightIn}&checkOut=${checkOut}&rooms=${rooms}&adults=${adults}`);
  expect(r.status).toBe(200);
  return r.data;
}

test.beforeAll(async () => {
  const s = loadState();
  const hp = (await login(s.hotelPartner)).token;
  const admin = await login(adminAccount());
  hotelId = (await must<{ id: string }>('POST', '/api/hotels', { name: hotelName, city, country: 'TR', address: 'E2E only', starRating: 4, organizationId: s.hotelOrgId, description: 'E2E otel açıklaması.' }, hp)).id;
  const room = await must<{ id: string }>('POST', `/api/hotels/${hotelId}/room-types`, { code: 'E2E_AILE', name: roomName, maxAdults: 3, maxChildren: 0, maxOccupancy: 3 }, hp);
  const plan = await must<{ id: string }>('POST', `/api/hotels/${hotelId}/rate-plans`, { code: 'E2E_AF', name: `E2E Aile Plan ${suffix}`, mealPlan: 'BREAKFAST', cancellationPolicy: 'FREE_CANCELLATION', freeCancellationDaysBefore: 2 }, hp);
  const nights = [nightIn, nightOut];
  await must('PUT', `/api/hotels/${hotelId}/inventory`, { items: nights.map(n => ({ roomTypeId: room.id, stayDate: n, allotment: 30, expectedVersion: null })), reason: 'e2e rooms fixture' }, hp);
  await must('PUT', `/api/hotels/${hotelId}/rates`, { items: nights.map((n, i) => ({ roomTypeId: room.id, ratePlanId: plan.id, stayDate: n, occupancy: 3, currency: 'TRY', amount: [900, 1400][i] })) }, hp);
  await ensureHotelDocuments(s.hotelOrgId, hotelId, hp, admin.token);
  await addPublicationPhotos(hotelId, hp);
  const req = await must<{ id: string; version: number }>('POST', `/api/hotels/${hotelId}/publication-requests`, {}, hp);
  await must('POST', `/api/admin/hotel-publications/${req.id}/decisions`, { decision: 'APPROVE_AND_PUBLISH', expectedVersion: req.version }, admin.token);
  // the public list shows the new hotel after publication (cache and index delay)
  await expect.poll(async () => JSON.stringify((await api('GET', `/api/hotels/discover?city=${encodeURIComponent(city)}&from=${nightIn}&days=30&adults=6&rooms=2`)).data ?? ''),
    { timeout: 60_000 }).toContain(hotelName);
});

// the home page has a second party form ("Tarihim ve bütçem belli"): the steppers are taken from the Tatil tab
test('guest: Oda follows the party, a changed value stays, results and hotel step name the rooms and the group price', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('combobox', { name: 'Tatil şehri' }).fill(city);
  await page.getByRole('option', { name: city, exact: true }).click();
  await page.getByRole('button', { name: '2-3 ay sonra' }).click();

  const rooms = page.getByTestId('planner-rooms');
  await expect(rooms).toHaveText('1'); // two adults
  for (let i = 0; i < 4; i++) await page.getByRole('tabpanel', { name: 'Tatil' }).getByRole('button', { name: 'Yetişkin artır' }).click();
  await expect(rooms).toHaveText('2'); // six adults, no click on Oda

  // a changed value stays while adults are added and removed
  await page.getByRole('tabpanel', { name: 'Tatil' }).getByRole('button', { name: 'Oda artır' }).click();
  await expect(rooms).toHaveText('3');
  await page.getByRole('tabpanel', { name: 'Tatil' }).getByRole('button', { name: 'Yetişkin artır' }).click();
  await expect(rooms).toHaveText('3');
  await page.getByRole('tabpanel', { name: 'Tatil' }).getByRole('button', { name: 'Yetişkin azalt' }).click();
  await expect(rooms).toHaveText('3');
  await page.getByRole('tabpanel', { name: 'Tatil' }).getByRole('button', { name: 'Oda azalt' }).click();
  await expect(rooms).toHaveText('2');

  await page.getByRole('button', { name: 'Otelleri göster' }).click();
  await page.waitForURL(/\/plan\?/);
  await expect(page.getByText('6 yetişkin · 2 oda')).toBeVisible();
  const card = page.getByTestId('plan-hotel-card').filter({ hasText: hotelName });
  await expect(card).toBeVisible();
  await expect(card).toContainText('2 oda, gecelik');
  await expectNoRawIcons(page);

  // hotel step: two nights, the room card says who sleeps where and that the price is for both rooms
  await card.click();
  await page.waitForURL(/\/plan\/hotel\//);
  await expect(page.getByRole('heading', { name: hotelName })).toBeVisible();
  const labels = await page.getByTestId('plan-day').evaluateAll(els => els.map(e => e.getAttribute('aria-label') ?? ''));
  const priced = labels.map((l, i) => (/, [\d.]+ TL$/.test(l) ? i : -1)).filter(i => i >= 0);
  expect(priced.length).toBe(2);
  await page.getByTestId('plan-day').nth(priced[0]).click();
  await page.getByTestId('plan-day').nth(priced[1] + 1).click();
  const group = page.getByTestId('room-group').filter({ hasText: roomName });
  await expect(group).toBeVisible();
  await expect(group.getByTestId('room-split')).toHaveText('Her odada 3 yetişkin');
  await expect(group).toContainText('2 oda, gecelik');

  // money: the card total is what the API answers for the whole group, not the price of one room twice
  const two = await offerTotal(2, 6);
  const one = await offerTotal(1, 3);
  expect(two.offers).toHaveLength(1);
  expect(one.offers).toHaveLength(1);
  expect(flat(await group.innerText())).toContain(money(two.offers[0].totalAmount));
  expect(two.offers[0].totalAmount).toBeCloseTo(one.offers[0].totalAmount * 2, 2);
  expect(two.offers[0].totalAmount).toBeGreaterThan(one.offers[0].totalAmount);
});

test('guest: one room for the group offers more rooms (planner and hotel page)', async ({ page }) => {
  const oneRoom = await offerTotal(1, 6);
  expect(oneRoom.offers).toHaveLength(0);
  expect(oneRoom.emptyReason?.code).toBe('NO_ROOM_TYPE_FOR_GROUP');
  const needed = oneRoom.emptyReason?.roomsNeeded;
  expect(needed).toBeGreaterThanOrEqual(2);

  // planner: Oda lowered to 1 finds nothing, the button repeats the search with one room more
  await page.goto('/');
  await page.getByRole('combobox', { name: 'Tatil şehri' }).fill(city);
  await page.getByRole('option', { name: city, exact: true }).click();
  await page.getByRole('button', { name: '2-3 ay sonra' }).click();
  for (let i = 0; i < 4; i++) await page.getByRole('tabpanel', { name: 'Tatil' }).getByRole('button', { name: 'Yetişkin artır' }).click();
  await page.getByRole('tabpanel', { name: 'Tatil' }).getByRole('button', { name: 'Oda azalt' }).click();
  await expect(page.getByTestId('planner-rooms')).toHaveText('1');
  await page.getByRole('button', { name: 'Otelleri göster' }).click();
  await page.waitForURL(/\/plan\?/);
  await expect(page.getByText('Bu dönemde bu kişi sayısı için 1 odada yer bulunamadı.')).toBeVisible();
  await page.getByRole('button', { name: '2 odayla ara' }).or(page.getByRole('link', { name: '2 odayla ara' })).click();
  await expect(page.getByText('6 yetişkin · 2 oda')).toBeVisible();
  await expect(page.getByTestId('plan-hotel-card').filter({ hasText: hotelName })).toBeVisible();

  // hotel page: the roomsNeeded text with its button
  await page.goto(`/hotels/${hotelId}?checkIn=${nightIn}&checkOut=${checkOut}&rooms=1&adults=6`);
  await expect(page.getByText(`Bu otelde bu kişi sayısı için en az ${needed} oda gerekir.`)).toBeVisible();
  await page.getByRole('button', { name: `${needed} odayla göster` }).click();
  const group = page.getByTestId('room-group').filter({ hasText: roomName });
  await expect(group).toBeVisible();
  await expect(group.getByTestId('room-split')).toHaveText('Her odada 3 yetişkin');
});

test('guest: /hotels never has more rooms than adults', async ({ page }) => {
  await page.goto('/hotels');
  const adults = page.getByLabel('Yetişkin', { exact: true });
  const rooms = page.getByLabel('Oda', { exact: true });
  await adults.fill('2');
  await rooms.fill('1');
  await rooms.fill('3');
  await expect(adults).toHaveValue('3');
  await adults.fill('2');
  await expect(rooms).toHaveValue('2');
});
