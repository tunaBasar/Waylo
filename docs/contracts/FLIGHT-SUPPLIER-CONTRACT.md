# Flight supplier contract (queue row 7d)

Source decisions: PRODUCT-DISCUSSION-NOTES.md "Ucuslar" + "Odeme modeli". Single contract for all 7d workers. Money `NUMERIC(12,2)`, `RoundingMode.HALF_EVEN`, currency `TRY` for INTERNAL. Times are UTC instants in APIs, shown in `Europe/Istanbul`. JSON in the existing `ApiResponse` envelope, errors in `ErrorResponse` with an `error` code.

Flow: offer (short lived) -> order -> payment -> ticketing (PNR / e-ticket) -> change/refund.

## 1. Where the code lives

- `flight-service` (8081): unchanged catalogue (airports, flights, admin CRUD). Existing admin flight and seat endpoints keep working untouched.
- `flight-seat-inventory-service` (8082): hosts the supplier layer, because seats and prices live there. Package `com.waylo.flightseatinventoryservice.supplier`.
- `payment-service`: supplier balance + ledger (phase B).
- `package-booking-service`: FLIGHT order (phase B).

## 2. `FlightSupplier` port

```java
interface FlightSupplier {
  String code();                                   // INTERNAL, later DUFFEL
  List<FlightOffer> searchOffers(OfferSearch s);   // from, to, date, adults (INTERNAL: adults == 1)
  FlightOffer getOffer(String offerId);            // re-price; OFFER_EXPIRED / INVALID_OFFER / FARE_CHANGED / NO_SEAT_AVAILABLE
  FlightHold hold(HoldCommand c);                  // price check + hold, idempotent per idempotencyKey
  FlightHold getHold(UUID holdId);
  FlightHold issueTicket(UUID holdId);             // PNR + e-ticket number, idempotent
  FlightHold cancel(UUID holdId);                  // drop hold or void ticket, idempotent
  RefundQuote refundQuote(UUID holdId);            // customerRefundAmount, supplierRecoverableAmount, rule
}
```

`FlightOffer {offerId, supplier, flightNumber, airline, departureAirport, arrivalAirport, departureTime, arrivalTime, cabin, currency, totalAmount (per passenger), availableSeats, expiresAt}`.
`FlightHold {holdId, supplier, flightNumber, airline, departureAirport, arrivalAirport, departureTime, arrivalTime, cabin, seatNumber, passengerFirstName, passengerLastName, currency, totalAmount, supplierNetAmount, status, expiresAt, pnr, ticketNumber}`.
`supplierNetAmount` is what we owe the supplier at ticketing. INTERNAL: always `0.00`.

### 2.1 Internal implementation (`InternalFlightSupplier`)

- Search: flight-service `GET /api/flights/search?from&to&date` (Feign), keep `SCHEDULED` flights departing later than `now + sales-cutoff` (default 120 min, `waylo.flight.sales-cutoff-minutes`), then one offer per cabin (`seat_type`) with the minimum seat price among free seats. Free = not closed and (available or hold expired).
- Offer id: stateless, HMAC-SHA256 signed `base64url(flightNumber|cabin|price|currency|expiresEpoch).base64url(sig)`, secret `waylo.flight.offer-secret` (env `FLIGHT_OFFER_SECRET`, compose falls back to `VOUCHER_SECRET`; no longer `INTERNAL_API_TOKEN`). The price is inside the signature so a client cannot alter it. **Offer TTL 10 min** (`waylo.flight.offer-ttl-minutes`): long enough to fill a passenger form, short enough that prices do not go stale.
- Hold: price must equal the offer price or 409 `FARE_CHANGED`. Seat chosen by number (`SELECT ... FOR UPDATE` on that seat) or, when `seatNumber` is omitted, cheapest free seat of the cabin (`FOR UPDATE SKIP LOCKED`). Runs in a read-write `@Transactional`. A partial unique index on `seat_holds(seat_id) WHERE status IN ('HELD','CONFIRMED')` backs it up. **Hold TTL 15 min** (`waylo.flight.hold-ttl-minutes`), same as car.
- Idempotency: same `idempotencyKey` returns the same hold, no second seat is taken.
- `issueTicket` (called by confirm): HELD and unexpired -> CONFIRMED, seat becomes permanently unavailable (`hold_expires_at = null`), PNR (6 chars, no I/O/0/1) and e-ticket number (`WL` + 11 digits) assigned. Expired or cancelled -> 409 `HOLD_EXPIRED`. Repeat call returns the same ticket.
- `cancel`: HELD or CONFIRMED -> CANCELLED, seat freed; repeat is a no-op.
- `refundQuote` (INTERNAL): customer gets the full amount back until the QR is scanned (scan is the payment trigger, so before it nothing was paid out); `supplierRecoverableAmount = 0.00`, rule `INTERNAL_FULL_REFUND_BEFORE_SCAN`.
- `SeatHoldExpiryScheduler` (every 60 s) marks expired HELD holds EXPIRED and frees their seats, and still releases legacy per-seat holds.
- Existing `POST /api/seat-inventory/seats/{flight}/reserve` (direct per-user hold) stays for backward compatibility. It must not be used for orders.
- Only one passenger per order for now (error 422 `PASSENGER_COUNT_UNSUPPORTED` when `adults != 1`). Multi passenger = several order items later, no port change.

### 2.2 `PaidSupplierAdapter` (shape only)

`interface PaidSupplierAdapter extends FlightSupplier { BigDecimal supplierBalance(); String supplierOrderRef(UUID holdId); }`

- No implementation class, no bean, no network call, no fake data. Property `waylo.flight.paid-supplier.enabled=false`. A Duffel-like adapter later is one new `@Service` guarded by `@ConditionalOnProperty(waylo.flight.paid-supplier.enabled=true)` with credentials only in env.
- For a paid supplier: `hold` returns `supplierNetAmount` (what we pay) and `totalAmount` (what the customer pays); `issueTicket` is where we pay the supplier and it must fail with `SUPPLIER_BALANCE_INSUFFICIENT` before any ticket exists, or `FARE_CHANGED` (new total in the message and `newTotalAmount`) if the supplier price moved; `cancel` voids and `refundQuote` returns airline-rule amounts (customer refund vs supplier recoverable).
- Switching supplier = new adapter + config. HTTP API, order flow and frontend do not change; the order item stores `supplier` code and `supplierOrderRef`.

## 3. Money model

Customer pays us one total (escrow, as for hotel/car). Ledger is append-only.

- INTERNAL (admin) flights: payment trigger = **QR boarding scan**. Escrow held per item; scan -> commission (vertical `FLIGHT`, rate must exist else `COMMISSION_RATE_MISSING`) and payout to the seller. Cancel before scan -> full refund from escrow per policy. Ticketing (PNR) happens at `markPaid` (confirm) and costs the supplier nothing.
- External supplier flights: payment trigger = **ticket issuance**. At ticketing payment-service debits the supplier net fare from the supplier balance (ledger `SUPPLIER_PAYOUT`), and our margin (customer total - net) is recognised. If the balance is below the net fare: no ticket, order stops in `TICKETING_FAILED` with `SUPPLIER_BALANCE_INSUFFICIENT`, customer is refunded in full (or the order waits for a top-up if admin chooses). If the fare changed at ticketing: order goes `AWAITING_FARE_CONFIRMATION`; customer confirms the new total (pays the difference) or the order is cancelled and refunded. We never absorb the difference. Airline cancellation: supplier-recoverable amount is credited back to the supplier balance (`SUPPLIER_REFUND`) and the customer refund follows `refundQuote`.

### 3.1 Supplier balance (payment-service, phase B)

Tables (Flyway, new V-number):
- `supplier_accounts`: `supplier` (PK, e.g. `DUFFEL`), `currency`, `balance NUMERIC(12,2) CHECK (balance >= 0)`, `version`, `updated_at`. Row is created by the first top-up. `INTERNAL` has no account.
- `supplier_ledger`: `id`, `supplier`, `entry_type` (`TOPUP`, `TICKET_PAYOUT`, `REFUND_CREDIT`, `ADJUSTMENT`), `amount` (signed, balance delta), `balance_after`, `order_id`, `order_item_id`, `idempotency_key` (unique), `created_by`, `created_at`. Append-only (no update/delete), balance only changes together with a ledger row in one transaction under `SELECT ... FOR UPDATE` on the account row.

Endpoints:
- Admin (`X-User-Role: ADMIN`): `POST /api/admin/supplier-accounts/{supplier}/topups {amount, currency, reference, idempotencyKey}` -> account; `GET /api/admin/supplier-accounts` (all accounts + balance); `GET /api/admin/supplier-accounts/{supplier}/ledger?page&size`.
- Internal (X-Service-Token): `POST /internal/supplier-payouts {supplier, orderId, orderItemId, amount, currency, idempotencyKey}` -> 200 or 422 `SUPPLIER_BALANCE_INSUFFICIENT` (body has `balance`, `required`), 404 `SUPPLIER_ACCOUNT_NOT_FOUND`; `POST /internal/supplier-credits` for refunds (same shape).
- A low balance threshold (`waylo.supplier.low-balance-threshold`, unset = no alert) is a later addition, not part of this contract.

## 4. Error codes

| HTTP | code | meaning |
|---|---|---|
| 409 | `OFFER_EXPIRED` | offer older than TTL, search again |
| 409 | `FARE_CHANGED` | seat price differs from offer; message carries the new amount |
| 409 | `NO_SEAT_AVAILABLE` | cabin sold out |
| 409 | `SEAT_ALREADY_RESERVED` | chosen seat taken |
| 409 | `HOLD_EXPIRED` | confirm after TTL or after cancel |
| 422 | `INVALID_OFFER`, `FLIGHT_NOT_BOOKABLE`, `SEAT_CABIN_MISMATCH`, `PASSENGER_COUNT_UNSUPPORTED` | business rule |
| 404 | `NOT_FOUND` | flight, seat or hold missing |
| 401 | `UNAUTHORIZED` | `/internal/**` without a valid signed `X-Service-Token` (fails closed) |
| 403 | `ADMIN_CANNOT_PURCHASE` | admin creating a flight order (package-booking) |
| 422 | `SUPPLIER_BALANCE_INSUFFICIENT` | supplier balance below net fare (payment-service) |
| 400 | `INVALID_AIRPORT`, `SAME_AIRPORT`, `INVALID_FLIGHT_SEARCH` | offer search / calendar input (section 9) |
| 503 | `SERVICE_UNAVAILABLE` | flight-service down (5xx, timeout, connection failure only) |

`INVALID_OFFER` means the offer id is unreadable or its signature is wrong.

## 5. HTTP API

Public (flight-seat-inventory-service, gateway route `/api/flight-offers/**`, no auth):
- `GET /api/flight-offers?from=IST&to=ESB&date=2026-11-04&adults=1` -> `FlightOffer[]`, sorted by departure then price.
- `GET /api/flight-offers/{offerId}` -> re-priced `FlightOffer` (409 `OFFER_EXPIRED` / `FARE_CHANGED`).
- Airports for the search form: existing `GET /api/airports`.

Internal (X-Service-Token, never routed by the gateway), path `/internal/flight-holds`:
- `POST /internal/flight-holds {offerId, seatNumber?, passengerFirstName, passengerLastName, principalUserId, idempotencyKey, orderCorrelationId}` -> `FlightHold`. Names: letters, space, apostrophe, hyphen, max 80, must be as on the ID.
- `GET /internal/flight-holds/{id}`, `POST /internal/flight-holds/{id}/confirm` (issues ticket), `POST /internal/flight-holds/{id}/release` (idempotent), `GET /internal/flight-holds/{id}/refund-quote`.

Admin: existing `/api/flights`, `/api/airports`, `/api/seat-inventory/seats` stay. New: supplier accounts in section 3.1.

Schema (flight-seat-inventory-service `V4__seat_holds_supplier.sql`): table `seat_holds` (id, idempotency_key unique, order_correlation_id, principal_user_id, seat_id FK, flight_number, seat_number, cabin, passenger names, currency, total_amount, departure/arrival time and airports, airline, status `HELD|CONFIRMED|CANCELLED|EXPIRED`, hold_expires_at, pnr, ticket_number, version, timestamps). The hold row snapshots flight data so a later flight edit does not rewrite history.

## 6. Orders, vouchers (package-booking-service, phase B)

- `POST /api/orders/flight {offerId, seatNumber?, passengerFirstName, passengerLastName}`: same pattern as `createHotelOrder` / car. ADMIN -> 403 `ADMIN_CANNOT_PURCHASE`. Order is not created without a successful hold. Hold failure maps the codes in section 4 through. Amount comes from the hold only. Release the hold if the order save fails. Idempotency key = `order-{correlationId}-flight`.
- Order item (vertical `FLIGHT`): `supplierOrganizationId` = the platform seller organization configured for flights, `fulfillmentRef = holdId`, `productRef = flightNumber`, new nullable columns `passengerFirstName`, `passengerLastName`, `flightNumber`, `departureAt`, `seatNumber`, `pnr`, `ticketNumber`, `supplier`, `supplierOrderRef`. Description: `"TK100 IST-ESB, 04.11.2026 09:30, koltuk 12A"`.
- markPaid confirms the hold (ticket issued, PNR and e-ticket number copied to the item). cancel releases it.
- Voucher / QR window for FLIGHT: **`departureAt - 3h` to `departureAt + 1h`**. Check-in desks and gates open about 3 h before an international departure and close 45-60 min before; the scan marks "service rendered" at boarding/check-in, so the window covers the full check-in to gate period plus 1 h grace for delayed flights (delays move the real time later, the departure time on the item is the scheduled one). A no-show after `departureAt + 1h` falls to the policy auto decision.
- Scanning is done by an operator of the seller organization (platform seller for internal flights) through the existing QR scan screen.

## 7. Frontend (phase B)

- Customer `/flights`: search (from/to airports, date, 1 passenger) -> offer cards (flight, times, cabin, price, "kalan koltuk" from `availableSeats`) -> `/flights/offer/[offerId]` passenger form (first/last name "kimlikteki gibi", optional seat picker from `GET /api/seat-inventory/seats/{flight}/available`) -> `POST /api/orders/flight` -> `/orders` -> pay. Show offer expiry countdown from `expiresAt`; on `OFFER_EXPIRED` or `FARE_CHANGED` show the message and return to the search. No fake data.
- Admin `/admin/supplier-balance`: accounts and balances, top-up form (amount, reference), ledger table. Shows "tedarikci bakiyesi yok" when no account exists (no invented numbers). The admin flight/airport/seat pages stay as they are.
- Customer `/orders` shows PNR and e-ticket number from the order item once present.

## 8. As built (phase B notes)

- Seller organization: package-booking `waylo.flight.seller-organization-id` (env `FLIGHT_SELLER_ORGANIZATION_ID`). Empty = `POST /api/orders/flight` answers 422 `FLIGHT_SELLER_NOT_CONFIGURED`. The org's owner scans boarding QRs. A FLIGHT commission rate for that org (or the FLIGHT default) must exist.
- Order item response gains `flight {flightNumber, departureAt, seatNumber, passengerFirstName, passengerLastName, pnr, ticketNumber, supplier}` (null for non-flight items). PNR and ticket appear after payment (markPaid confirms the hold).
- Gateway: `/api/flight-offers/**` (GET public) to the seat service, `/api/admin/supplier-accounts/**` to payment-service. `/internal/**` is never routed.
- Frontend: `/flights` (search over `/api/flight-offers`), `/flights/offer?id=` (countdown, passenger form, optional seat), `/admin/supplier-balance`.
- The external-supplier ticketing payout (`/internal/supplier-payouts`) exists and is tested, but nothing calls it until a paid adapter exists.

## 9. Search input errors are client errors, never 503 (added 07:50, night shift D37)

Found by a live edge probe: `GET /api/flight-offers` answered 503 `SERVICE_UNAVAILABLE` (and logged ERROR "Dependency
unavailable") for an empty `from`, a malformed code (`XX`, `ISTA`, `I'T`), an unknown airport (`XXX`) and the same
airport on both sides (`IST`/`ist`); `GET /api/flight-offers/calendar` did the same for the same airport. flight-service
answers these with 400/404 and flight-seat-inventory wrapped every `FeignException` as "Flight service unavailable".
Rules, for both the offer search and the calendar (flight-seat-inventory only, one shared validation):
- `from`/`to` are trimmed and upper-cased (Locale.ROOT); missing or not exactly 3 letters A-Z -> 400 `INVALID_AIRPORT`
  ("from and to must be 3-letter IATA codes", the calendar's existing code and message).
- Equal after normalising -> 400 `SAME_AIRPORT` ("from and to must differ"). Checked before any call to flight-service.
- A well-formed but unknown airport (flight-service 404) -> the offer search returns 200 with an empty list, the same
  answer the calendar already gives (every day empty). An unknown airport is "no flights", not an outage.
- Any other 4xx from flight-service on these two reads (unexpected after the checks above) -> 400 `INVALID_FLIGHT_SEARCH`
  ("Flight search parameters are invalid"), logged at WARN. Only 5xx, timeouts and connection failures stay 503
  `SERVICE_UNAVAILABLE` at ERROR.
- Offer re-pricing, holds, seats and tickets keep their current mapping (offer ids are signed, inputs already checked).
- Error table (section 4) gains: 400 `INVALID_AIRPORT`, 400 `SAME_AIRPORT`, 400 `INVALID_FLIGHT_SEARCH`.
Clients already block the same airport (web and mobile forms, the planner shows legs only when origin != destination),
so no client change is needed; web `flightErrorMessage` and mobile fall back to their generic search error text.

## 10. Several passengers per flight booking (added 30.11, user approval 09:57, D39-D41)

Today a flight can be sold to one passenger only (`adults` must be 1), so a planner trip for 2 adults gets one flight
ticket. This section allows 1 to 9 passengers per flight booking. Each passenger still becomes one order item with its own
hold, ticket, PNR, voucher QR, check-in and escrow item, so check-in, cancellation, payment, split bill and notifications
keep working per passenger without change.

### 10.1 Offers, re-pricing and calendar (flight-seat-inventory-service)
- `adults` (default 1) is accepted from 1 to 9 on `GET /api/flight-offers`, `GET /api/flight-offers/calendar` and, new,
  `GET /api/flight-offers/{offerId}?adults=`. Outside 1..9: 422 `PASSENGER_COUNT_UNSUPPORTED` ("adults must be between 1
  and 9"). One shared check replaces `requireSupportedAdults`.
- A cabin is offered only when it has at least `adults` free seats.
- Group fare: the per-passenger price is the price of the `adults`-th cheapest free seat of the cabin. When all seats of a
  cabin cost the same (every schedule today) this is the cabin minimum, and for `adults=1` it is exactly today's price.
  Every passenger of the booking pays this per-passenger price.
- `FlightOffer` gains `adults` (int) and `groupTotal` (= `totalAmount` x `adults`, scale 2). `totalAmount` stays the
  per-passenger price, `availableSeats` stays the free-seat count of the cabin.
- The offer id format does not change: it signs the per-passenger price, so the same offer id serves every hold of the
  group.
- One shared helper (`cabinFares(free, adults)`) computes the cabins and prices for the offer list, the re-pricing and the
  calendar, so the calendar keeps exact parity with the list for every `adults` value: `minPrice` = lowest per-passenger
  price of the day, `flights` = flights with at least one cabin that has `adults` free seats.
- Re-pricing with `adults=N`: fewer than N free seats in the cabin -> 409 `NO_SEAT_AVAILABLE`; per-passenger price differs
  from the signed price -> 409 `FARE_CHANGED` (as today); otherwise the offer with `adults` and `groupTotal`.
- Hold (internal API unchanged, one passenger per hold): the seat (the chosen one, or the cheapest free one) must cost at
  most the signed per-passenger price, otherwise 409 `FARE_CHANGED` (as today when the price went up); the hold is
  charged the signed per-passenger price. Equal-priced cabins behave exactly as today.

### 10.2 Orders (package-booking-service)
- A FLIGHT item of `POST /api/orders/package` gains `flightPassengers`: 1 to 9 entries of `{firstName, lastName,
  identityType, identityNumber, nationality, seatNumber}` with the rules of the single passenger fields today (names as on
  the ID: letters, space, apostrophe, hyphen, max 80; identity through the existing `PassengerIdentity` rules; seat
  optional). An item uses either `flightPassengers` or the old flat fields (`passengerFirstName`, `passengerLastName`,
  `identityType`, `identityNumber`, `nationality`, `seatNumber`), never both: 400 `BAD_REQUEST` "Use either
  flightPassengers or the single passenger fields". Old carts keep sending the flat fields and keep working.
- The item expands into one order item per passenger, in list order, each with its own hold (idempotency key per item and
  passenger). All or nothing: any failure releases every hold of the order (the existing rollback) and the error keeps the
  cart item index (`PackageItemFailedException`), with "passenger k" in the message.
- Checked before any hold is taken: every passenger identity; the same identity number twice in one item -> 400
  `DUPLICATE_IDENTITY`; the same seat number twice in one item -> 400 `DUPLICATE_SEAT`; the same identity number on two
  FLIGHT items with the same offer id -> 400 `DUPLICATE_IDENTITY`.
- Pricing, escrow, vouchers, check-in and cancellation work per order item as today (a promo code still applies once
  per order, on the first item that accepts it). Order item descriptions stay as today; the passenger name is in the
  item's flight details.
- `POST /api/orders/flight` stays single-passenger; groups use the package endpoint. API-DOCS.md and
  PACKAGE-ORDER-CONTRACT.md document `flightPassengers` and the new codes.

### 10.3 Clients (web and mobile)
- Flight search (web `/flights`, mobile flights tab): "Yolcu" count 1-9 (web select, mobile stepper with 44 pt buttons
  labelled "Yolcu sayısını azalt" / "Yolcu sayısını artır"), default 1, in the web URL (`adults`) and in recent flight
  searches (old entries mean 1). Results show the per-passenger price ("kişi başı") and, when `adults` > 1, the total
  ("2 yolcu: 3.300 TL"). The fare strip passes `adults`.
- Offer screen (web `/flights/offer?id=&adults=`, mobile `/flight/[id]` with an `adults` param): re-price with `adults`,
  one card per passenger ("1. yolcu", "2. yolcu", ...), passenger 1 prefilled from the account as today
  (CUSTOMER-EXTRAS-CONTRACT.md section 3, never identity numbers), the others empty; identity fields per passenger with
  the existing validators and the "T.C. vatandaşı değilim" switch. Web seat select per passenger, optional, listing only
  seats priced at most the per-passenger price, a seat taken by one passenger disabled for the others. The client blocks
  duplicate identity numbers before sending. The total is shown.
- Cart: one cart item per flight booking. New items always use `request: { offerId, flightPassengers: [...] }` (also for
  1 passenger), amount = `groupTotal`, label like "WD5335 IST → AYT, 2 yolcu" (web ASCII style). The display-only `trip`
  field gains `passengers` (count). Identity numbers are stripped on persist per passenger and asked again per passenger
  (the bus re-entry UI pattern). Old persisted flat flight items keep working.
- Web direct purchase on the offer page: 1 passenger keeps `POST /api/orders/flight`; 2+ passengers send
  `POST /api/orders/package` with one FLIGHT item (`flightPassengers`) and the promo code, then go where the single
  purchase goes today.
- Planner transport step: flight legs search with `adults = min(plan adults, 9)` and show "Uçak ayağı en fazla 9 yolcu için
  aranır." when the plan has more; offer links carry `adults`; the "Sepette" header shows the count ("Sepette: WD5335
  11:45 Ekonomi, 2 yolcu"). The bus leg link carries `adults`; the bus page shows "Planınızda N yolcu var: N koltuk
  seçin." when `adults` is present (a hint, not enforced).
- Error texts (web in its ASCII style): `PASSENGER_COUNT_UNSUPPORTED` "En fazla 9 yolcu seçilebilir.",
  `DUPLICATE_IDENTITY` "Aynı kimlik numarası birden fazla yolcuda kullanılamaz.", `DUPLICATE_SEAT` "Aynı koltuk iki
  yolcuya seçilemez.", `NO_SEAT_AVAILABLE` "Bu kabinde yeterli boş koltuk kalmadı."
- Order screens show the passenger name on every flight item.

### 10.4 Tests
- flight-seat-inventory: group fare helper (equal prices, mixed prices, fewer free seats than `adults`), list and calendar
  parity for `adults` 1..3, re-pricing with `adults`, hold of a cheaper seat charged the signed price, a dearer seat
  `FARE_CHANGED`, `adults` 0 and 10 -> 422.
- package-booking: 3 passengers -> 3 order items and 3 holds with distinct keys; rollback when the hold of passenger 2
  fails; `DUPLICATE_IDENTITY` (same item, two items with the same offer id), `DUPLICATE_SEAT`; both forms -> 400; a flat
  item behaves exactly as today.
- web node tests and mobile jest for the pure helpers (passenger list validation, totals, cart labels, strip and re-entry
  of identity numbers, legacy flat items).
- Live (architect): the flight scripts keep passing; a 2-passenger booking from the planner on web and mobile.

### 10.5 Seat choice per passenger on mobile (added 30.11 12:10, parity with the web offer page)
The mobile flight screen offers the same optional seat per passenger as the web: the seats come from
`GET /api/seat-inventory/seats/{flightNumber}/available`, filtered to the offer's cabin and to seats priced at most the
per-passenger price (a dearer seat would be refused at hold time with FARE_CHANGED); "Koltuk (isteğe bağlı)" per
passenger card with "Otomatik" as the default; a seat chosen by one passenger is disabled for the others; the cart
request carries `seatNumber` only for passengers who chose one. On a failed seat list the cards work without seats
(no error banner). Tests: the pure filters and the "taken by another passenger" rule.

## 11. Round trip search "Gidiş-dönüş" (spec written 30.11 15:05 for the next session, not started)
Obilet, Enuygun and Skyscanner open their flight search on "Gidiş-dönüş". Waylo's /flights (web) and the flights tab
(mobile) are one-way only; return legs exist only inside the planner (transport step: "Gidis" and "Donus" legs with
their own fare strips, offers marked "Sepette"). This reuses that pattern; no backend change.
- Search form: a two-option switch "Tek yön" / "Gidiş-dönüş" (default Tek yön to keep today's links), a "Dönüş"
  date shown only for Gidiş-dönüş, not before the departure date (client "today" rules of section 15 of
  SEARCH-DISCOVERY), the passenger count shared by both legs. Web URL: `trip=round&returnDate=YYYY-MM-DD` next to the
  existing `from`, `to`, `date`, `adults`; recent searches store the return date (old entries mean one-way).
- Results in round-trip mode: two sections "Gidiş: IST → AYT, 8 Aralık" and "Dönüş: AYT → IST, 12 Aralık", each with
  its own 7-day fare strip (section 10 parity rules) and offer cards (travel time, +1, kişi başı and group total as
  today). The planner's leg components are the model: an offer already in the cart for that leg shows "Sepette".
- Choosing an offer opens the existing offer page with `adults` (passenger cards, identity, seats); after "Sepete
  ekle" the back link returns to the same round-trip results. Each leg is its own cart item and order item set
  (section 10.2); there is no combined fare and no promise that both legs are booked together.
- Summary bar under the two sections when both legs are in the cart: "Gidiş ve dönüş sepette: <sum>" with a link to
  the cart.
- Price alert (SEARCH-DISCOVERY 18) stays per leg (the button under each section).
- Tests: web node tests and mobile jest for the URL/recent-search round trip, return-date validation, the leg
  titles and the "both in cart" summary; live: a 2-passenger IST-AYT round trip on web and mobile, both legs paid in
  one order.

