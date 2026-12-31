import { expect, test } from '@playwright/test';
import { api, createTrackedUser, expectNoRawIcons, friendDisplayName, loadState, login, patchState, psql, signIn } from './helpers';

// Sources: frontend/src/app/(customer)/friends/page.tsx (testids friend-email, friend-add, friend-incoming, friend-list),
// frontend/src/app/(customer)/orders/SplitPanel.tsx (split-open, split-create, split-confirm, split-panel, split-share,
// split-pay-mine), frontend/src/app/(customer)/orders/page.tsx (order-card with data-order-id, status label),
// frontend/src/app/(customer)/split-invitations/page.tsx (split-invitation, Kabul et), frontend/src/lib/split.ts (labels).
test('split bill: friends -> owner splits a hotel order -> friend accepts and pays -> owner pays -> confirmed for both', async ({ browser }) => {
  test.setTimeout(110_000);
  const s = loadState();
  const ownerName = 'Sahip';
  const friendName = 'Dost';
  const owner = await createTrackedUser('splitown', ownerName);
  const friend = await createTrackedUser('splitfr', friendName);
  const friendLabel = friendDisplayName(friendName);

  const ownerCtx = await browser.newContext();
  const friendCtx = await browser.newContext();
  try {
    await signIn(ownerCtx, owner);
    await signIn(friendCtx, friend);
    const op = await ownerCtx.newPage();
    const fp = await friendCtx.newPage();

    // friends: request by e-mail, accept
    await op.goto('/friends');
    await expect(op.getByRole('heading', { name: 'Arkadaşlarım' })).toBeVisible();
    await op.getByTestId('friend-email').fill(friend.email);
    await op.getByTestId('friend-add').click();
    await expect(op.getByTestId('friend-note')).toBeVisible(); // neutral text, same for unknown e-mails

    await fp.goto('/friends');
    const incoming = fp.getByTestId('friend-incoming');
    // the crm customer rows are created asynchronously after registration: retry the visit briefly
    await expect(async () => { await fp.reload(); await expect(incoming).toBeVisible({ timeout: 4_000 }); }).toPass({ timeout: 30_000 });
    await expect(incoming).toContainText(friendDisplayName(ownerName));
    await incoming.getByRole('button', { name: 'Kabul et' }).click();
    await expect(fp.getByTestId('friend-list')).toContainText(friendDisplayName(ownerName));
    await op.reload();
    await expect(op.getByTestId('friend-list')).toContainText(friendLabel);

    // owner orders the fixture hotel through the API (quote -> package order), as the UI cart would
    const ot = await login(owner);
    const roomTypeId = psql('hotel_db', `SELECT id FROM room_types WHERE hotel_id='${s.hotelId}' LIMIT 1`);
    const ratePlanId = psql('hotel_db', `SELECT id FROM rate_plans WHERE hotel_id='${s.hotelId}' LIMIT 1`);
    const quote = await api('POST', '/api/quotes', {
      hotelId: s.hotelId, roomTypeId, ratePlanId, checkIn: s.checkIn, checkOut: s.checkOut, rooms: 1, adults: 2, childrenAges: [],
    }, ot.token);
    expect(quote.status).toBeLessThan(300);
    const created = await api('POST', '/api/orders/package', { items: [{ vertical: 'HOTEL', quoteId: quote.data.quoteId }] }, ot.token);
    expect(created.status).toBeLessThan(300);
    const orderId = created.data.id as string;
    patchState({ orderIds: [...loadState().orderIds, orderId] });

    // owner opens it in the orders UI and splits it with the friend
    await op.goto('/orders');
    const ownerCard = op.locator(`[data-testid="order-card"][data-order-id="${orderId}"]`);
    await expect(ownerCard).toBeVisible();
    await expect(ownerCard).toContainText('Ödeme bekleniyor');
    await ownerCard.getByTestId('split-open').click();
    const create = ownerCard.getByTestId('split-create');
    await create.getByRole('checkbox', { name: friendLabel }).check();
    await expect(create.getByTestId('split-preview')).toContainText('1.250,00'); // 2.500 TL / 2
    await create.getByTestId('split-confirm').click();
    const ownerPanel = ownerCard.getByTestId('split-panel');
    await expect(ownerPanel).toBeVisible();
    await expect(ownerPanel.getByTestId('split-share')).toHaveCount(2);
    await expect(ownerPanel.getByTestId('split-countdown')).toBeVisible();
    await expectNoRawIcons(op);

    // friend accepts on the invitations page
    await fp.goto('/split-invitations');
    await expect(fp.getByRole('heading', { name: 'Bölüşme davetleri' })).toBeVisible();
    const invite = fp.getByTestId('split-invitation');
    await expect(invite).toHaveCount(1);
    await expect(invite).toContainText(friendDisplayName(ownerName));
    await expect(invite).toContainText('Payınız: ');
    await invite.getByRole('button', { name: 'Kabul et' }).click();
    await expect(invite.getByRole('button', { name: 'Kabul et' })).toHaveCount(0);

    // friend pays the share in the (shared) order card
    await fp.goto('/orders');
    const friendCard = fp.locator(`[data-testid="order-card"][data-order-id="${orderId}"]`);
    await expect(friendCard).toBeVisible();
    await expect(friendCard.getByTestId('shared-badge')).toBeVisible();
    await friendCard.getByTestId('split-pay-mine').click();
    await expect(friendCard.getByTestId('split-share').filter({ hasText: 'Siz' })).toContainText('Ödendi');

    // owner pays the own share, order becomes confirmed (payment events can take a moment: reload until it shows)
    await op.reload();
    const ownerCard2 = op.locator(`[data-testid="order-card"][data-order-id="${orderId}"]`);
    await ownerCard2.getByTestId('split-pay-mine').click();
    await expect(ownerCard2.getByTestId('split-share').filter({ hasText: 'Siz' })).toContainText('Ödendi');
    await expect(async () => {
      await op.reload();
      await expect(op.locator(`[data-testid="order-card"][data-order-id="${orderId}"]`)).toContainText('Onaylandı', { timeout: 3_000 });
    }).toPass({ timeout: 30_000 });
    await expect(async () => {
      await fp.reload();
      await expect(fp.locator(`[data-testid="order-card"][data-order-id="${orderId}"]`)).toContainText('Onaylandı', { timeout: 3_000 });
    }).toPass({ timeout: 30_000 });
    await expect(op.locator(`[data-testid="order-card"][data-order-id="${orderId}"]`).getByTestId('split-panel')).toContainText('Herkes ödedi');

    const check = await api('GET', `/api/orders/${orderId}`, undefined, ot.token);
    expect(check.data.status).toBe('CONFIRMED');
  } finally {
    await ownerCtx.close();
    await friendCtx.close();
  }
});