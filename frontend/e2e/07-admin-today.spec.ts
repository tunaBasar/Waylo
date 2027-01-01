import { expect, test } from '@playwright/test';
import { API, adminAccount, api, expectNoRawIcons, loadState, login, pngBuffer, signIn } from './helpers';

test.beforeEach(async ({ context }) => { await signIn(context, adminAccount()); });

interface AdminMediaPage { items: { media: { id: string; hotelId: string; reviewStatus: string } }[] }

test('admin media review: a PENDING photo appears and approving it makes it approved', async ({ page }) => {
  const s = loadState();
  const admin = (await login(adminAccount())).token;
  let pending = await api<AdminMediaPage>('GET', `/api/admin/hotel-media?reviewStatus=PENDING&hotelId=${s.hotelId}&size=50`, undefined, admin);
  if (!pending.data.items.some(i => i.media.hotelId === s.hotelId)) {
    // self-contained: spec 6 normally leaves a PENDING photo, but this spec must also pass when run alone
    const partner = (await login(s.hotelPartner)).token;
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(pngBuffer(800, 600))], { type: 'image/png' }), 'e2e-admin-review.png');
    const up = await api('POST', `/api/hotels/${s.hotelId}/media`, undefined, partner, form);
    expect(up.status, 'own PENDING fixture photo uploaded').toBeLessThan(300);
    pending = await api<AdminMediaPage>('GET', `/api/admin/hotel-media?reviewStatus=PENDING&hotelId=${s.hotelId}&size=50`, undefined, admin);
  }
  const photo = pending.data.items.find(i => i.media.hotelId === s.hotelId);
  expect(photo, 'a PENDING photo exists for the fixture hotel').toBeTruthy();

  await page.goto('/admin/hotel-publications');
  await page.getByRole('button', { name: 'Fotoğraflar', exact: true }).click();
  await expect(page.getByRole('button', { name: 'İncelemede', exact: true })).toBeVisible();
  const card = page.locator('div.rounded-xl', { hasText: s.hotelName }).first();
  // PENDING photos of script hotels can stand before ours: page on with "Sonraki" until the card shows
  const next = page.getByRole('button', { name: 'Sonraki', exact: true });
  for (let i = 0; i < 20 && !(await card.isVisible()) && (await next.isVisible()) && (await next.isEnabled()); i++) {
    await next.click();
    await card.waitFor({ state: 'visible', timeout: 1500 }).catch(() => undefined);
  }
  await expect(card).toBeVisible();
  await expect(card).toContainText('800x600');
  await expect(card).toContainText('İncelemede');
  await expectNoRawIcons(page);

  await card.getByRole('button', { name: 'Fotoğrafı onayla', exact: true }).click();
  await expect(page.getByText('Fotoğraf onaylandı')).toBeVisible();

  await page.getByRole('button', { name: 'Onaylandı', exact: true }).click();
  const approved = page.locator('div.rounded-xl', { hasText: s.hotelName }).first();
  await expect(approved).toContainText('Onaylandı');
  const after = await api<AdminMediaPage>('GET', `/api/admin/hotel-media?reviewStatus=APPROVED&hotelId=${s.hotelId}&size=50`, undefined, admin);
  expect(after.data.items.some(i => i.media.id === photo!.media.id)).toBe(true);
});

test('admin payments: reconciliation section renders a table or the empty state without error', async ({ page }) => {
  await page.goto('/admin/payments');
  await expect(page.getByRole('heading', { name: 'Mutabakat' })).toBeVisible();
  const admin = (await login(adminAccount())).token;
  const rec = await api<{ total: number; items: unknown[] }>('GET', '/api/admin/payment-reconciliation?page=0&size=20', undefined, admin);
  expect(rec.status).toBe(200);
  const section = page.locator('section', { has: page.getByRole('heading', { name: 'Mutabakat' }) });
  if (rec.data.items.length > 0) await expect(section.locator('table tbody tr').first()).toBeVisible();
  else await expect(section.getByText('Kayıt yok')).toBeVisible();
  await expect(page.getByText('Mutabakat kayıtları yüklenemedi')).toHaveCount(0);
  await expectNoRawIcons(page);
});

test('admin notifications: FAILED and GAVE_UP tabs switch cleanly, retry explanation is visible', async ({ page }) => {
  await page.goto('/admin/notifications');
  await expect(page.getByRole('heading', { name: 'Bildirimler' })).toBeVisible();
  await expect(page.getByText(/otomatik olarak 1 dk, 5 dk, 30 dk, 2 sa ve 12 sa sonra yeniden denenir/)).toBeVisible();
  const admin = (await login(adminAccount())).token;
  for (const [label, status] of [['Başarısız', 'FAILED'], ['Vazgeçildi', 'GAVE_UP']] as const) {
    await page.getByRole('button', { name: label, exact: true }).click();
    const list = await api<{ recipient: string }[]>('GET', `/api/notifications/status/${status}`, undefined, admin);
    expect(list.status).toBe(200);
    if (list.data.length > 0) await expect(page.getByText(list.data[0].recipient, { exact: true }).first()).toBeVisible();
    else await expect(page.getByText('Bildirim bulunamadı')).toBeVisible();
    // Next.js keeps an empty route announcer with role=alert on every page: assert there is no error text, not no element
    await expect(page.locator('[role=alert]:not(#__next-route-announcer__)').filter({ hasText: /\S/ })).toHaveCount(0);
    await expect(page.getByText(/otomatik olarak 1 dk/)).toBeVisible();
    await expectNoRawIcons(page);
  }
});

test('admin flights: upcoming flights are paged with the server total, search narrows on the server', async ({ page }) => {
  const admin = (await login(adminAccount())).token;
  const count = async (q: string) => {
    const res = await fetch(`${API}/api/flights?size=1&${q}`, { headers: { Authorization: `Bearer ${admin}` } });
    expect(res.status).toBe(200);
    return Number(res.headers.get('X-Total-Count'));
  };
  const upcoming = await count('upcoming=true');
  const all = await count('');
  expect(all).toBeGreaterThanOrEqual(upcoming);

  await page.goto('/admin');
  // the admin home shows counts in Turkish format (6.546)
  await expect(page.locator('a[href="/admin/flights"]', { hasText: 'Yaklaşan uçuşlar' }).last())
    .toContainText(new Intl.NumberFormat('tr-TR').format(upcoming));

  await page.goto('/admin/flights');
  const shownFirst = Math.min(upcoming, 50);
  await expect(page.getByText(upcoming > 0 ? `Toplam ${upcoming} uçuş (1-${shownFirst})` : 'Toplam 0 uçuş')).toBeVisible();
  if (upcoming > 50) {
    await page.getByRole('button', { name: 'Sonraki' }).click();
    await expect(page.getByText(`Toplam ${upcoming} uçuş (51-`)).toBeVisible();
    await expect(page.getByText(/^Sayfa 2 \/ \d+$/)).toBeVisible();
  }

  // Search by number runs on the server: the total is the matching count, not a filter over the loaded page.
  const first = await api<{ flightNumber: string }[]>('GET', '/api/flights?size=1&upcoming=true', undefined, admin);
  if (first.data.length > 0) {
    const no = first.data[0].flightNumber;
    const matching = await count(`upcoming=true&flightNumber=${encodeURIComponent(no)}`);
    const filters = page.getByTestId('flight-filters');
    await filters.getByLabel('Uçuş no').fill(no.toLowerCase());
    await filters.getByRole('button', { name: /Ara$/ }).click();
    await expect(page.getByText(`Toplam ${matching} uçuş (1-${Math.min(matching, 50)})`)).toBeVisible();
    await expect(page.getByText(no, { exact: false }).first()).toBeVisible();
    await filters.getByRole('button', { name: 'Temizle' }).click();
  }

  await page.getByLabel('Geçmiş ve iptal edilenleri de göster').check();
  await expect(page.getByText(all > 0 ? `Toplam ${all} uçuş (1-${Math.min(all, 50)})` : 'Toplam 0 uçuş')).toBeVisible();
  await expectNoRawIcons(page);
});