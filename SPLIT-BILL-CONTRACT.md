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
("{owner} hesabı seninle bölüşmek istiyor: payın {amount}, son gün {deadline}"), SPLIT_SHARE_DECLINED,
SPLIT_CONSENT_CODE ("{payer} senin payını ödemek istiyor. Onaylıyorsan bu kodu ona söyle: {code}. Kod 10 dakika
geçerli."), SPLIT_COMPLETED, SPLIT_EXPIRED (with refund note). The code appears only in that user's notification and
e-mail body, never in logs.

## 6. Clients (mobile + web)
Friends screen (add by e-mail, incoming/outgoing requests, list, remove); on an unpaid order: "Hesabı bölüştür" (pick
friends, preview of equal shares and the 24 h deadline, confirm); split panel on the order (shares with status, live
deadline countdown, "Payımı öde", "Başkasının payını öde" -> request code -> enter code -> pay, owner: reassign or
cancel); invitations list ("Bölüşme davetleri") with accept/decline; orders list marks shared orders. No invented data.
