import { expect, test } from '@playwright/test';
import { api, expectNoRawIcons, loadState, login, patchState, pickDate, signIn } from './helpers';

/** A checksum-valid invented T.C. number (same rule as the identity validator). */
function tckn(): string {
  const d = [1 + Math.floor(Math.random() * 9)];
  for (let i = 1; i < 9; i++) d.push(Math.floor(Math.random() * 10));
  const odd = d[0] + d[2] + d[4] + d[6] + d[8], even = d[1] + d[3] + d[5] + d[7];
  d.push(((odd * 7 - even) % 10 + 10) % 10);
  d.push(d.reduce((a, b) => a + b, 0) % 10);
  return d.join('');
}

// DECISIONS-3112 8.3/8.4 (CANLI-KONTROL-51 8.6): an adult and a child; the child cannot be booked without a guardian,
// the adult of the same booking can be picked, then the order is a pending TOUR order with both travellers.
// Uses a published tour with two free places on a departure (crocodile's seed or test-tours.py --keep); skipped otherwise.
test('tour: adult and child, the child needs a guardian, then a pending order with both travellers', async ({ page, context }) => {
  const s = loadState();
  const list = await api<{ items: { id: string }[] }>('GET', '/api/tours?page=0');
  let tourId: string | null = null; let departure: { id: string; date: string; time: string } | null = null;
  for (const c of list.data?.items ?? []) {
    const t = await api<{ departures: { id: string; date: string; time: string; free: number; state: string }[] }>('GET', `/api/tours/${c.id}`);
    const d = (t.data?.departures ?? []).find(x => x.free >= 2 && x.state !== 'CANCELLED' && x.state !== 'CLOSED');
    if (d) { tourId = c.id; departure = d; break; }
  }
  test.skip(!tourId || !departure, 'no published tour with two free places');
  await signIn(context, s.customer);
  await page.goto(`/turlar/${tourId}`);
  await page.getByRole('radio', { name: new RegExp(departure!.date.split('-').reverse().join('\\.')) }).check();

  const first = page.locator('fieldset', { hasText: '1. katılımcı' });
  await first.getByLabel('Ad', { exact: true }).fill('Ali');
  await first.getByLabel('Soyad', { exact: true }).fill('Yılmaz');
  await first.getByLabel('T.C. kimlik numarası').fill(tckn());
  await pickDate(page, first.getByRole('button', { name: /Doğum tarihi/ }), '1984-04-04');
  await page.getByRole('button', { name: 'Katılımcı ekle' }).click();
  const second = page.locator('fieldset', { hasText: '2. katılımcı' });
  await second.getByLabel('Ad', { exact: true }).fill('Elif');
  await second.getByLabel('Soyad', { exact: true }).fill('Yılmaz');
  await second.getByLabel('T.C. kimlik numarası').fill(tckn());
  const day = new Date(Date.now() - 8 * 365 * 86_400_000).toISOString().slice(0, 10);
  await pickDate(page, second.getByRole('button', { name: /Doğum tarihi/ }), day);
  await expect(second).toContainText('18 yaşından küçük');
  await page.getByLabel('İletişim telefonu').fill('+905301234567');

  // without a guardian the booking is refused and the page says why
  await page.getByRole('button', { name: 'Rezervasyon yap' }).click();
  await expect(second.getByText(/Velinin|veli/i).first()).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/turlar/${tourId}`));

  // the adult of the same booking as guardian: only the phone is asked
  await second.getByLabel('Veli', { exact: true }).selectOption({ label: 'Ali Yılmaz' });
  await expect(second.getByLabel('Veli adı soyadı')).toHaveCount(0);
  await second.getByLabel('Veli telefonu').fill('+905301112233');
  await page.getByRole('button', { name: 'Rezervasyon yap' }).click();
  await page.waitForURL(/\/orders\?created=/);
  const orderId = new URL(page.url()).searchParams.get('created')!;
  patchState({ orderIds: [...loadState().orderIds, orderId], tourOrderId: orderId } as never);
  const card = page.locator(`[data-testid="order-card"][data-order-id="${orderId}"]`);
  await expect(card).toContainText('Ödeme bekleniyor');
  await expect(card).toContainText('Katılımcılar: Ali Yılmaz (yetişkin), Elif Yılmaz (çocuk)');
  await expect(card).toContainText('TÜRSAB belge no');
  await expectNoRawIcons(page);
  const o = await api('GET', `/api/orders/${orderId}`, undefined, (await login(s.customer)).token);
  expect(o.data.items[0].vertical).toBe('TOUR');
});
