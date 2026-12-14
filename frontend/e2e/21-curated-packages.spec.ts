import { expect, test, type Browser, type BrowserContext } from '@playwright/test';
import { adminAccount, api, expectNoRawIcons, loadState, login, signIn, waitForPublicVisible, type Loose } from './helpers';

/**
 * D118 "Hazır paketler" end to end (docs/contracts/CURATED-PACKAGES-CONTRACT.md sections 3, 6 and 7):
 * the hotel partner builds a package in the panel and sends it for review, the admin publishes it, the customer finds
 * it on the home shelf and on /paketler, opens it, picks a date and "Paketi planla" lands on the planner hotel step
 * with the package banner; the partner list then shows "Yayında". Uses only the global fixture (hotel partner, hotel
 * with stock around checkIn, customer, bootstrap admin); the package is archived at the end.
 */

const suffix = Date.now().toString(36);
const title = `E2E paket ${suffix}`;
let packageId: string | null = null;

async function asUser(browser: Browser, account: { email: string; password: string }): Promise<BrowserContext> {
  const context = await browser.newContext();
  await signIn(context, account);
  return context;
}

test.afterAll(async () => {
  const s = loadState();
  const t = (await login(s.hotelPartner)).token;
  if (!packageId) {
    const list = await api<Loose[]>('GET', `/api/partner/organizations/${s.hotelOrgId}/curated-packages`, undefined, t);
    packageId = (list.data ?? []).find(p => p.title === title)?.id ?? null;
  }
  if (packageId) await api('DELETE', `/api/partner/organizations/${s.hotelOrgId}/curated-packages/${packageId}`, undefined, t);
});

test('curated package: partner creates and submits, admin publishes, customer plans it, partner sees Yayında', async ({ browser }) => {
  const s = loadState();

  // 1. Partner: new package in the panel editor, then "İncelemeye gönder".
  const partner = await asUser(browser, s.hotelPartner);
  const pp = await partner.newPage();
  await pp.goto('/partner/packages');
  await expect(pp.getByRole('heading', { name: 'Paketlerim' })).toBeVisible();
  await expect(pp.getByRole('link', { name: 'Paketlerim' }).first()).toBeVisible(); // nav item for the owner
  await pp.goto('/partner/packages/new');
  await expect(pp.getByRole('heading', { name: 'Yeni paket' })).toBeVisible();
  await pp.getByLabel('Başlık').fill(title);
  await pp.getByLabel('Kısa açıklama').fill('E2E test paketi, gerçek bir teklif değildir.');
  // A HOTEL organization sees its own hotels in the list before any search. The Field label wraps the select, so the
  // select is found through its label text span (its accessible name also carries the selected option).
  const hotelSelect = pp.locator('label').filter({ has: pp.locator('span', { hasText: /^Otel$/ }) }).locator('select');
  await hotelSelect.selectOption({ label: `${s.hotelName} · ${s.hotelCity}` });
  await expect(pp.getByLabel('Oda tipi')).toBeEnabled();
  await pp.getByLabel('Gece sayısı').selectOption({ label: '1 gece' });
  await expect(pp.getByLabel('Ulaşım')).toHaveValue('NONE');
  const preview = pp.getByRole('complementary', { name: 'Önizleme' });
  await expect(preview).toContainText(title);
  await expect(preview).toContainText(`Otel: ${s.hotelName}`);
  await expect(preview).toContainText('1 gece');
  await expectNoRawIcons(pp);
  await pp.getByRole('button', { name: 'İncelemeye gönder' }).click();

  await pp.waitForURL(/\/partner\/packages$/);
  const partnerRow = pp.getByRole('row').filter({ hasText: title });
  await expect(partnerRow).toContainText('İncelemede');
  await expect(partnerRow).toContainText('0 satış');
  await expect(partnerRow.getByRole('button', { name: 'İncelemeden geri çek' })).toBeVisible();

  // 2. Admin: İncelemede is the first tab and selected; "Yayınla" approves.
  const admin = await asUser(browser, adminAccount());
  const ap = await admin.newPage();
  await ap.goto('/admin/packages');
  await expect(ap.getByRole('heading', { name: 'Hazır paketler' })).toBeVisible();
  const statusTabs = ap.getByRole('group', { name: 'Durum' }).getByRole('button');
  await expect(statusTabs.first()).toHaveText('İncelemede');
  await expect(statusTabs.first()).toHaveAttribute('aria-pressed', 'true');
  const adminRow = ap.getByRole('row').filter({ hasText: title });
  await expect(adminRow).toContainText('İncelemede');
  await adminRow.getByRole('button', { name: 'Yayınla' }).click();
  await expect(adminRow).toHaveCount(0);
  await ap.getByRole('group', { name: 'Durum' }).getByRole('button', { name: 'Yayında' }).click();
  await expect(ap.getByRole('row').filter({ hasText: title })).toContainText('Yayında');
  await expectNoRawIcons(ap);
  await admin.close();

  // The public list answers without a token (contract 4.1).
  await waitForPublicVisible([{ path: `/api/curated-packages?city=${encodeURIComponent(s.hotelCity)}&page=0&size=12`, needle: title }]);

  // 3. Customer: home shelf, /paketler, detail, date, "Paketi planla" -> planner hotel step with the banner.
  const customer = await asUser(browser, s.customer);
  const cp = await customer.newPage();
  await cp.goto('/');
  const shelf = cp.getByTestId('home-packages');
  await expect(shelf.getByRole('heading', { name: 'Hazır paketler' })).toBeVisible();
  await expect(shelf.getByTestId('package-card').filter({ hasText: title })).toBeVisible();

  await cp.goto(`/paketler?city=${encodeURIComponent(s.hotelCity)}`);
  await expect(cp.getByRole('heading', { name: 'Hazır paketler', level: 1 })).toBeVisible();
  const card = cp.getByTestId('package-card').filter({ hasText: title });
  await expect(card).toBeVisible();
  await expectNoRawIcons(cp);
  await card.click();

  await cp.waitForURL(/\/paketler\/[^/?]+$/);
  packageId = decodeURIComponent(new URL(cp.url()).pathname.split('/').pop() ?? '') || packageId;
  await expect(cp.getByRole('heading', { name: title, level: 1 })).toBeVisible();
  await expect(cp.getByText(`Hazırlayan: `).first()).toBeVisible();
  await expect(cp.getByRole('heading', { name: 'Pakette neler var' })).toBeVisible();
  await expect(cp.getByText(`Otel: ${s.hotelName}`)).toBeVisible();
  await cp.getByLabel('Giriş tarihi').fill(s.checkIn);
  const planButton = cp.getByTestId('pkg-plan');
  await expect(planButton).toHaveText('Paketi planla');
  await expect(planButton).toBeEnabled();
  await planButton.click();

  await cp.waitForURL(new RegExp(`/plan/hotel/${s.hotelId}`));
  const banner = cp.getByTestId('plan-package-banner');
  await expect(banner).toBeVisible();
  await expect(banner).toContainText(`Hazır paket: ${title}`);
  await expect(cp.getByRole('heading', { name: s.hotelName })).toBeVisible();
  await customer.close();

  // 4. Partner: the list now shows Yayında with "Yayından kaldır".
  await pp.reload();
  const publishedRow = pp.getByRole('row').filter({ hasText: title });
  await expect(publishedRow).toContainText('Yayında');
  await expect(publishedRow.getByRole('button', { name: 'Yayından kaldır' })).toBeVisible();
  await partner.close();
});
