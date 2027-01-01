# Split bill contract (night shift 2026-11-29, user direction C, decisions of 27.11 17:46)

User: friends can split an order; each pays an equal share; someone may pay another person's share only with that
person's one-time consent code; everyone has 1 day; if not everyone paid, the order is cancelled and every payment is
refunded from escrow; when everyone paid the order is confirmed and every participant sees it with the QR codes.
Competitors: group-travel platforms give each traveller a link to pay their own share and confirm the trip only when
everyone paid before a deadline. No SMS provider and no verified phone number exist yet: the consent code is delivered
in the app (notification list + push) and by e-mail (BLOCKERS_FOR_HUMAN: SMS later).

## 1. Friends (crm-service; it already holds every customer's name and e-mail)
Table `friendships (id, requester_id, addressee_id, status PENDING|ACCEPTED|DECLINED, created_at, responded_at)`,
one row per unordered pair (unique on least/greatest id). Customer endpoints (own data only):
- `POST /api/friends/requests {email}` -> always 202 with the same body (no account enumeration). Creates PENDING when a
  customer with that e-mail exists, is not the caller and no row exists; a DECLINED row older than 7 days may be
  re-requested. Publishes `FRIEND_REQUESTED`.
- `GET /api/friends` -> accepted friends `[{ userId, displayName }]` where displayName = first name + last initial
  ("Ece K."); e-mails are never shown to other users.
- `GET /api/friends/requests` -> `{ incoming: [{ id, displayName, createdAt }], outgoing: [{ id, displayName, createdAt }] }`.
- `POST /api/friends/requests/{id}/accept|decline` (addressee only; accept publishes `FRIEND_ACCEPTED`),
  `DELETE /api/friends/{userId}` (either side).
- Internal (service token like the notification read): `GET /internal/friends/check?userId=&others=a,b,c` ->
  `{ allFriends: bool, notFriends: [ids] }` and `GET /internal/customers/display-names?ids=` -> `{ id: displayName }`.
Gateway: `/api/friends`, `/api/friends/**` -> crm-service (authenticated customers).

## 2. Split order (package-booking-service)
Tables `order_splits (order_id PK, owner_id, status OPEN|COMPLETED|EXPIRED|CANCELLED, deadline_at, created_at,
completed_at)` and `order_split_shares (id, order_id, participant_id, amount, currency, status
INVITED|ACCEPTED|DECLINED|PAID|REFUNDED, payer_id, payment_intent_id, paid_at, created_at, updated_at)`;
`split_consent_codes (id, share_id, payer_id, code_hash, expires_at, attempts, used_at)`.
- `POST /api/orders/{id}/split { participantIds: [1..9] }` by the owner of an order that is awaiting payment, has no
  payment started and is not split yet; every participant must be an accepted friend (crm check) -> 422
  `SPLIT_NOT_FRIENDS`. Shares: owner + participants, equal amounts rounded down to kuruş, the remainder added to the
  owner's share; owner share ACCEPTED, others INVITED. deadline = now + 24 h. Every item hold of the order is extended
  to the deadline through the verticals' internal extend endpoints (section 4); if one refuses -> 409
  `SPLIT_HOLD_UNAVAILABLE` and the order stays a normal order. The order's hold expiry becomes the deadline.
  Publishes `SPLIT_INVITED` per participant.
- `GET /api/orders/{id}/split` (owner or any participant): status, deadline, my share id, shares `[{ shareId,
  displayName, amount, currency, status, paidByDisplayName, paidAt }]`.
- `GET /api/split-invitations` (caller's open splits as a participant): order id, owner displayName, item summary
  (the existing one-line descriptions), total, my share, status, deadline.
- Participant: `POST .../split/shares/{shareId}/accept|decline` (own share only; decline publishes
  `SPLIT_SHARE_DECLINED` to the owner). Owner: `POST .../split/shares/{shareId}/reassign { participantId }` for a
  DECLINED share (another accepted friend -> INVITED, or the owner himself -> ACCEPTED); `POST .../split/cancel`
  cancels split AND order (holds released, every PAID share refunded in full).
- Pay my share: `POST .../split/shares/{shareId}/payment-intent` (share participant, status ACCEPTED) -> payment-service
  share intent (section 3) -> `{ intentId, amount, currency }`; the client confirms with the existing
  `POST /api/payments/intents/{id}/confirm`.
- Pay someone else's share: payer (owner or a participant of this split) `POST .../split/shares/{shareId}/consent-requests`
  -> a 6-digit code (stored as a hash, 10 minutes, 5 attempts, one active code per share and payer) is sent ONLY to the
  share's participant (`SPLIT_CONSENT_CODE` event carries the code for that user's notification; it is never logged or
  returned to the payer). The payer then calls `POST .../split/shares/{shareId}/payment-intent { consentCode }`;
  wrong/expired code -> 422 `CONSENT_CODE_INVALID` (attempts counted). The share's payer becomes the caller.
- Paid: payment-service calls `POST /internal/orders/{id}/split/shares/{shareId}/paid { intentId, payerId }`
  (idempotent). When every share is PAID: split COMPLETED and the existing "order paid" path runs (items confirmed,
  vouchers issued), `SPLIT_COMPLETED` to everyone.
- Deadline: a scheduler (like the existing hold-expiry jobs) expires OPEN splits past the deadline: split EXPIRED,
  order cancelled with holds released, every PAID share refunded in full through payment-service, `SPLIT_EXPIRED` to
  everyone.
- Visibility: participants with an ACCEPTED or PAID share may read the order and, once confirmed, its vouchers/QR;
  `GET /api/orders` of a participant lists the order with `shared: true` and `ownerDisplayName`. Only the owner may
  cancel a confirmed order (existing policy); its refund is distributed to the payers pro rata to their paid shares.
- 2.6 What a payer may do (i1, 01.01.2027). A payer (ACCEPTED or PAID share, `shared: true`) sees what the order page
  shows him: items, amounts, status, the vouchers/QR (he may board or check in with them). The rest stays with the
  owner: the bus e-ticket (passenger list and PNR of bus-service, owner only; the payer's page says "E-bilet sipariş
  sahibinde (owner). Siz binişte aşağıdaki karekodu gösterebilirsiniz." instead of a button that ends in 404), item and
  order cancellation, seat changes and check-in, invoice data (`OrderInvoiceBlock owner=false` reads only), the
  booking document of the order. A payer never sees identity numbers or contact data of other travellers.

## 3. Payments (payment-service)
- Internal `POST /internal/payments/orders/{orderId}/share-intents { shareId, payerId, amount, currency }` creates a
  TEST-provider intent bound to (order, share, payer); `POST /api/payments/intents/{id}/confirm` only by its payer.
  Capture of a share intent calls the package-booking split `paid` endpoint instead of the whole-order `paid`.
- Escrow: the order's items are funded once every share is captured (same escrow entries as a single payment, with the
  funding intents recorded); refunds before confirmation return each captured share intent in full; refunds after
  confirmation are split across the captured intents pro rata (rounding remainder to the largest share), ledger
  entries per intent.

## 4. Hold extension (hotel, car, bus, flight services)
`POST /internal/{hotel|car|bus|flight}-holds/{holdId}/extend { until }` (service token as the other internal hold
calls): a HELD hold's expiry becomes `until` when `until` is in the future and at most 24 h 5 min after the hold was
created; idempotent (never shortens); other states -> 409. Expiry jobs keep working with the new time.

## 5. Notifications (notification-service)
New event types with Turkish texts (in-app list + push + e-mail): FRIEND_REQUESTED, FRIEND_ACCEPTED, SPLIT_INVITED
("{owner} hesabı sizinle bölüşmek istiyor: payınız {amount}, son gün {deadline} saatine kadar", deadline as dd.MM.yyyy HH:mm Istanbul
time, PERSONA-FIXES 12.4/12.5), SPLIT_SHARE_DECLINED,
SPLIT_CONSENT_CODE ("{payer} sizin payınızı ödemek istiyor. Onaylıyorsanız bu kodu ona söyleyin: {code}. Kod 10 dakika
geçerli."), SPLIT_COMPLETED, SPLIT_EXPIRED (with refund note). All texts use "siz" and name the page "Seyahatlerim". The code appears only in that user's notification and
e-mail body, never in logs.

## 6. Clients (mobile + web)
Friends screen (add by e-mail, incoming/outgoing requests, list, remove); on an unpaid order: "Hesabı bölüştür" (pick
friends, preview of equal shares and the 24 h deadline, confirm); split panel on the order (shares with status, live
deadline countdown, "Payımı öde", "Başkasının payını öde" -> request code -> enter code -> pay, owner: reassign or
cancel); invitations list ("Bölüşme davetleri") with accept/decline; orders list marks shared orders. No invented data.

## 7. Escrow per share payment (added 30.11, user approval 09:57, D42)

Today, when every share of a split order is paid, the order's escrow items point at one "anchor" intent (the largest
share) and carry no provider item reference: `fundSplitIfComplete` passes no item refs, a release calls the provider once
on the anchor payment for the whole supplier amount, and a refund sends each payer's part with the anchor's (missing)
item reference. The TEST provider accepts this; a real marketplace provider (iyzico) settles every payment's basket items
separately, so each share payment must be released and refunded on its own items. Besides, the allocation sent to the
provider at authorize time (each share split over the items, rounded per share) and the ledger captures (each item split
over the shares, rounded per item) can differ by a kuruş.

### 7.1 One exact allocation, used everywhere
- Canonical order of the shares: `createdAt`, then `id`. Share k covers the range [offset_k, offset_k + amount_k) of the
  order total, where offset_k is the sum of the amounts of the shares before it. The shares tile the total exactly.
- Canonical order of the order items: ascending `orderItemId` (string order). Y_j = sum of the first j item amounts
  (Y_0 = 0), T = Y_n = the items' total, X_k = offset_k + amount_k (X_(k-1) = offset_k).
- Proportional rule (PERSONA-FIXES-CONTRACT.md 12.10, share intents created from 31.12.2026 on): with
  F(x, y) = floor_to_kurus(x y / T), allocation(k, j) = F(X_k, Y_j) - F(X_(k-1), Y_j) - F(X_k, Y_(j-1)) + F(X_(k-1), Y_(j-1)).
  Every share's allocations add up exactly to its amount and every item's to its charged amount; each share pays its
  proportion of every item (within 2 kuruş; two equal shares differ by at most 1 kuruş on the first and the last item and
  2 kuruş on an item in between).
- Supplier part of item j by the cumulative floor rule over the shares: S_j(x) = floor_to_kurus(supplier_j x / T), exact at
  x = T; the supplier part of share k is S_j(X_k) - S_j(X_(k-1)). The same rule splits a platform-funded discount (platform
  cost). Commission part = allocation + platform cost part - supplier part. Every share computes its own parts from its own
  range only, and the parts of each item add up exactly to the item's values.
- Fallback (tiny amounts): when some non-zero item has amount_j x floor_to_kurus(T / 10) < 0.02 x T, a share of a tenth of
  the order (the smallest one 2 can make) could get a part under 1 kuruş, so every share of that order keeps the tiling:
  allocation(k, j) = length of [X_(k-1), X_k) intersected with [Y_(j-1), Y_j), supplier part S_j(b) - S_j(a) with
  S_j(x) = floor_to_kurus(supplier_j x (x - Y_(j-1)) / amount_j) inside the item. The decision reads only the items, so
  every share of an order decides alike. A smaller share under the proportional rule is rejected (it cannot occur).
- Rows already stored stay as they are; release and refund keep using the stored rows.
- Service fees (PERSONA-FIXES-CONTRACT.md 12.21): every item with a fee has a fee column right after it, so the columns tile
  the ORDER total T (items plus fees) and the same F applies; a fee column has no supplier part. The row keeps its fee part
  in `share_item_allocations.service_fee_amount` (V23, null on older rows). The provider gets the item part as gross at
  authorize (like a single payment) and the fee part as the fee of that item's hosted basket line, so each basket adds up to
  its payment; the ledger books the fee per share payment. A fee that goes back (airline cancel, never confirmed) goes back
  to every payer from his own payment and item ref; rows without a fee part keep the single refund on one intent.
- This single allocation is what the provider receives at authorize time (one `ItemAllocation` per non-zero part, gross =
  allocation, sub-merchant price = supplier part), what the ledger captures per intent, and what release and refund use.

### 7.2 Changes
- package-booking: the share intent request (`POST /internal/payments/orders/{orderId}/share-intents`) gains `offset`
  (sum of the amounts of the shares before this share in the canonical order, scale 2). Nothing else changes there.
- payment-service, new Flyway migration (next free version): `payment_intents.share_offset` (nullable) and table
  `share_item_allocations` (id, payment_intent_id, order_id, order_item_id, amount, supplier_amount, platform_cost,
  provider_item_ref, status HELD | RELEASED | REFUNDED, settled_at, created_at; unique (payment_intent_id,
  order_item_id)). Validation: 0 <= offset and offset + amount <= order total, else 422 `SHARE_OFFSET_INVALID`.
- Confirming a share intent: the provider gets the share's allocations (7.1); on success one allocation row per non-zero
  part is stored with the provider item ref returned for that item.
- Funding (all shares captured): escrow items are created as today (anchor intent kept for aggregates and status); the
  ledger capture of every item is booked per allocation row (correlation = that row's intent).
- Release of an escrow item of a split order: one `releaseItem` per allocation row (its intent's provider payment id,
  its provider item ref, its supplier part and commission part) and one ledger release group per row (correlation = its
  intent); rows RELEASED. Payout and partner earnings keep reading the escrow item totals.
- Full refund of an escrow item of a split order (cancellation with FULL_REFUND, items that failed at confirmation): one
  `refundItem` per allocation row (its payment, its item ref, its amount) and one ledger refund group per row; rows
  REFUNDED.
- Refund of an unfunded split (deadline expiry): unchanged (each captured payment voided); its rows become REFUNDED.
- Share intents created before this change (no offset) keep today's behaviour; single-payer orders are byte-for-byte
  unchanged. The reconciliation view keeps working and every ledger group balances.

### 7.3 Tests
- Allocation math: equal shares with a remainder, shares not aligned with items, one item, many items, a 0.01 share; row
  and column sums exact; supplier parts never negative and summing to the item supplier amount; platform cost split.
- Provider calls per allocation with the right payment ids, item refs and amounts on confirm, release and refund; ledger
  per intent balanced; back-compat without offset; single payer unchanged; package-booking sends the right offset.
- Live (architect): live_split.py plus allocation rows checked in payment_db after pay, release and refund.

### 7.4 Edge cases as implemented (10:31, D44)
- Platform-funded discounts or a zero commission: the supplier part of a row can exceed its amount plus platform cost part
  by up to two kuruş under the proportional rule (one under the tiling), so a row's commission part can be -0.02 (the
  item's parts still add up exactly). The ledger books a negative commission part
  as a debit on PLATFORM_COMMISSION, so every group stays balanced.
- Rows are used for an item only when its HELD rows are complete: every row belongs to a captured share payment of the
  order and together they cover the item amount. Otherwise, for example a split whose first share intents were created
  before this change without an offset, the item keeps the pro rata path of section 3. A share intent created without
  an offset gets one when package-booking asks for it again before it is paid.
- A failed paid-call or funding after the authorization rolls the rows back with the local transaction, and the
  provider payment is cancelled as before, so a retry can store its rows again.
- Supplier parts use the commission rate at the time of each share payment. If an admin changes the rate while a split
  is open, the rows can differ from the escrow item's supplier amount, and the reconciliation view shows the difference.

## D153 (01.01.2027): the deadline ends before the journey

Found on order #263613a4: the split of an order with a bus at 08:00 the next day got a deadline of 13:48 that day.
- The split deadline is the earlier of the window (order creation + `waylo.split.deadline-minutes`, default 24 h) and
  2 hours before the earliest start of a live (not cancelled) item of the order. Start of a HOTEL item for this rule:
  22:00 Istanbul of the check-in day (so a stay of tonight can be split until 20:00); bus, car, tour and flight: the real
  departure / pickup time.
- When that service-bound deadline leaves less than 1 hour from now, the split is refused: 409 `SPLIT_TOO_LATE`,
  "Hizmet yakında başlıyor, arkadaşlarınızın ödemesi için yeterli süre kalmadı. Bu siparişi bölüşmeden ödeyin."
- Texts no longer promise 24 h: "Herkesin payını son ödeme saatine kadar ödemesi gerekir: en fazla 24 saat, yolculuk
  yakınsa daha kısa. Ödemeyen olursa sipariş iptal edilir ve yapılan ödemeler iade edilir." Invitations, mails and the
  panel show the real deadline.

