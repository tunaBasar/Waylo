# Cancellation contract (queue row 8)

Source decisions: PRODUCT-DISCUSSION-NOTES.md "Ödeme modeli: emanet + QR" (cancel before scan: refund from escrow per policy, never claw back from the seller; no-show: automatic decision per policy after the window; every money movement is an append-only ledger entry). Money `NUMERIC(12,2)`, `RoundingMode.HALF_EVEN`. Times `Europe/Istanbul`.

## 1. Policy snapshot (package-booking-service, Flyway V8)

`order_items` gains `cancellation_policy` (`FREE_CANCELLATION | FREE_UNTIL | NON_REFUNDABLE`, default `FREE_CANCELLATION`), `cancel_free_hours_before` (int, required iff `FREE_UNTIL`), `cancel_outcome` (`REFUND | NO_REFUND | NO_SHOW`), `refund_amount`. The policy is written once at order creation and never re-read from the supplier. Old rows keep `FREE_CANCELLATION` (= today's full refund).

Source per vertical:
- HOTEL: the rate plan `CancellationPolicy`, exposed with `freeCancellationDaysBefore` (N) on the hotel-service hold response (quote snapshot). `FREE_CANCELLATION` with N becomes `FREE_UNTIL` with hours = N*24 before check-in 00:00 Europe/Istanbul (no refund after); N null stays `FREE_CANCELLATION`; `NON_REFUNDABLE` unchanged. Order items expose `freeCancellationUntil` (FREE_UNTIL: serviceStart - hours, FREE_CANCELLATION: serviceStart, NON_REFUNDABLE or unknown start: null).
- CAR, BUS, FLIGHT: no supplier exposes cancellation terms today, so the platform configuration applies: `waylo.cancellation.{car,bus,flight}.policy` (env `WAYLO_CANCELLATION_{CAR,BUS,FLIGHT}_POLICY`) and `...free-hours-before` (env `WAYLO_CANCELLATION_{CAR,BUS,FLIGHT}_FREE_HOURS_BEFORE`). Unset means `FREE_CANCELLATION`. No commercial numbers are shipped. If a supplier hold response later carries terms, they take precedence over configuration.

`FREE_UNTIL`: full refund while `now <= serviceStart - hours`, else no refund. `serviceStart`: hotel check-in 00:00, car/bus `pickupAt`, flight `departureAt`.

## 2. Outcomes (payment-service)

Escrow state machine stays `HELD -> RELEASED | REFUNDED`. `escrow_items.settlement_reason` (V6) records `REDEMPTION | TICKETING | CANCEL_NO_REFUND | NO_SHOW | CANCEL_REFUND`.
- Full refund: `HELD -> REFUNDED`, ledger `DR CUSTOMER_FUNDS_HELD / CR CUSTOMER_REFUND` for the charged net amount (promo included, the customer gets back what was paid).
- No refund: `HELD -> RELEASED`, normal release ledger (supplier share to `SUPPLIER_PAYABLE`, commission to `PLATFORM_COMMISSION`, platform-funded discount to `PLATFORM_DISCOUNT_COST`). Commission and supplier amounts are the snapshots taken at capture.
- Partial refunds do not exist. Discounted items: refund is all or nothing of the charged net, so ledger reversal is exact (proportional share is 100% or 0%).
- Promo: usage is released (pricing-service release) only when every item was fully refunded. A no-refund item consumes the promo.
- Seller money is never clawed back. A redeemed (`RELEASED` by scan/ticketing) item cannot be cancelled: 422 `ESCROW_ALREADY_RELEASED`.
- Idempotent: repeating cancel returns the recorded outcome and writes no ledger entries.

Internal endpoints (signed `X-Service-Token`): `POST /internal/escrow-items/{orderItemId}/cancellation-preview|cancel` body `{policy, freeHoursBefore, serviceStartAt}`, `POST .../no-show`. Result: `{outcome REFUND|NO_REFUND, cancellable, refundAmount, supplierAmount, commissionAmount, chargedAmount, currency, status}`.

## 3. Customer API (package-booking-service)

- `GET /api/orders/{id}/cancellation-preview` (owner only) -> `{orderId, cancellable, blockedReason, currency, totalRefund, items[{orderItemId, description, policy, freeHoursBefore, outcome, chargedAmount, refundAmount}]}`. Read only. `blockedReason`: `ALREADY_CANCELLED | TERMINAL_STATE | ALREADY_USED`. A PENDING order previews 0 refund (nothing was paid).
- `POST /api/orders/{id}/cancel` (existing) now decides per item from the stored snapshot. It first checks every item is still cancellable, then cancels all. A second cancel returns 422 `ALREADY_CANCELLED`. The preview and the actual refund use the same evaluator, so they match unless the clock crosses a `FREE_UNTIL` deadline between the two calls.

## 4. No-show

Scheduled job in package-booking-service (`waylo.cancellation.no-show-interval-ms`, default 60000): vouchers still `ACTIVE` with `valid_until < now` call payment-service `no-show`, then the voucher becomes `NO_SHOW` and the item `cancel_outcome=NO_SHOW`. Escrow is released to the partner (minus commission) for BOTH `NON_REFUNDABLE` and `FREE_CANCELLATION`: the service time passed and the customer did not cancel in time. Failure leaves the voucher `ACTIVE`, the next run retries. Repeats are no-ops.

## 5. Frontend

`/orders` shows the policy text per item and a cancel button on CONFIRMED and PENDING orders. The button loads the preview and shows "X TL iade edilecek" (or "İade yapılmayacak"), then asks for confirmation before `POST cancel`.

## Open user decisions

1. RESOLVED 2026-12-08 (D67-D71, USER-DECISIONS-0812-CONTRACT.md §1): FLIGHT FREE_UNTIL 24 h before departure and no cancel after online check-in, CAR FREE_UNTIL 24 h before pickup, BUS FREE_UNTIL 12 h (Karayolu Taşıma Yön. md. 36/8; the 6-month open ticket after 12 h is BUS-COMPLIANCE-CONTRACT.md §5). Platform configuration for now; bounded supplier choice later.
2. RESOLVED 2026-11-26: hotel `freeCancellationDaysBefore` N is evaluated as `FREE_UNTIL` with N*24 hours before check-in 00:00 Europe/Istanbul. Old orders keep their stored snapshot.
3. Partial refunds (e.g. keep first night or a cancellation fee) are out of scope.
4. A refund of an already released flight ticket with the external supplier is not handled.

## 6. Car after pickup (DECISIONS-3112 1.2, 31.12.2026)

A picked up car keeps its escrow HELD until the return record, so the released escrow no longer stops a cancel. Every cancel path (order cancel,
item cancel and its quote, cancellation preview, split cancel) refuses it itself with 422 `RENTAL_PICKED_UP` "Araç teslim alındı, kiralama iptal
edilemez."; money moving paths take the voucher then item row locks the scan takes, so a scan and a cancel at the same moment never both win. The
no-show job skips a picked up car. Waylo's own staff refund in payment-service stays possible. Items scanned before the change stay released.
