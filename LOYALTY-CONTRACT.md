# LOYALTY contract (D66)

User decision 08.12 (K4-B): loyalty points are switched on: 1 point per 1 TRY paid, 100 points = 1 TRY off. Spending
at checkout and the return of points on refunds are built before earning is switched on.

Today (crm-service `LoyaltyService`): points are awarded once per order item when the item is REDEEMED (service
used), `points-per-try` = 0 so nothing is awarded, tiers only rise, points and tier are hidden in the apps while the
mechanism is off. There is no spending and no reversal path.

Rules for the worker: CLAUDE.md Agent working rules; tests written, never run (static checks only through heavy.sh);
edit files only with the edit/write tools; no commit; new Flyway migrations only; one bean constructor per class;
Turkish texts with correct letters.

## 1. Ledger (crm-service)

New table `loyalty_transactions` (customer_id, type, points, order_id, order_item_id, idempotency_key unique,
created_at, note). Types: EARN, HOLD, COMMIT, RELEASE, RETURN, REVERSAL, ADJUST. The customer row keeps `loyalty_points`
(spendable balance) and `held_points`; every change of both happens in the same transaction as its ledger row, with
the customer row locked. Balances never go below zero (a REVERSAL larger than the balance takes the balance to 0 and
records the shortfall in `note`).

## 2. Earning

`waylo.crm.loyalty.points-per-try: 1` (env can override). Earning stays on redemption (an item earns when the
service was used, so "book, earn, cancel" cannot happen). Points = floor(amount actually paid for the item in TRY,
after discounts and after points spent on it) x points-per-try. Tiers stay off (thresholds 0) until a later decision.

## 3. Spending at checkout

3.1 Value: 100 points = 1,00 TL, spent in steps of 100 points. At most half of the order total (after other
discounts) can be paid with points, so a card payment always remains. Only TRY orders.
3.2 Web checkout and mobile checkout: "Puanlarımı kullan" with the balance ("1.250 puan = 12,50 TL"), the amount that
will be used and the new total. Off by default.
3.3 Pricing: the points become a platform-funded discount line "Puan indirimi" (PLATFORM funded, so partner payouts do
not change, PAYOUT-CONTRACT 10.3), distributed over the order items in proportion to their amounts, so a later
partial refund knows how many points belong to each item.
3.4 Holds: creating the order places a HOLD (crm internal call, idempotent by order id); a captured payment COMMITs
it; a failed or expired payment RELEASEs it. A HOLD older than the order expiry is released by the existing pending
order expiry path or a crm job.

## 4. Refunds

4.1 Cancelling an order or item that used points RETURNs the points of the cancelled part (proportional, floor) to the
spendable balance, together with the money refund; a refund of 0 TL (after the free cancellation deadline) returns no
points.
4.2 If an item that already EARNED points is refunded later (admin adjustment), a REVERSAL removes those points.

## 5. Screens

- Profile (web and mobile): balance in points and TL, "Nasıl çalışır?" (1 TL = 1 puan, hizmet kullanıldıktan sonra
  yüklenir, 100 puan = 1 TL, siparişin en fazla yarısı), history list from the ledger (date, text, +/- points).
- Order detail: "Bu siparişte 1.250 puan kullanıldı" and, after redemption, "Bu siparişten 980 puan kazandınız".
- Admin customers page: balance and a manual adjustment (+/-) with a required reason (ledger type ADJUST).

## 6. Order of work and switch-on

Ledger and holds, spending, refunds, screens; earning (`points-per-try: 1`) is switched on in the same change set
only when the rest is in place. Existing customers start at 0 points (no back-award).

## 7. Done when

Tests: ledger invariants under concurrent calls, idempotency, 50 % cap, 100-point steps, hold/commit/release,
proportional return and floor, reversal to zero, earning after discounts and spent points, admin adjustment reason.
Web and mobile unit tests for the checkout toggle, profile balance and history.
