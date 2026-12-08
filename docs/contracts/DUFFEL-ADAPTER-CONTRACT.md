# DUFFEL-ADAPTER contract (D94, D93)

User 08.12 17:11: the Duffel account is open. Build the paid-supplier adapter that FLIGHT-SUPPLIER-CONTRACT §2.2 already
shapes, against Duffel's test mode. The access token arrives in `.env` as `DUFFEL_ACCESS_TOKEN` (starts with
`duffel_test_`); until then everything is built and unit-tested against recorded JSON, and the adapter stays off.

Rules for workers: CLAUDE.md Agent working rules; tests written, never run (compile, tsc and eslint only, through
heavy.sh, one command at a time); edit files only with the edit/write tools; no commit; new Flyway migrations only; one
constructor per bean; compose files only get added lines; correct Turkish letters; never print or log the token.

## 0. Duffel facts this contract relies on (docs read 08.12)

- Base `https://api.duffel.com`; headers `Authorization: Bearer <token>`, `Duffel-Version: v2`,
  `Accept: application/json`, `Accept-Encoding: gzip`, `Content-Type: application/json`. Bodies are wrapped in `data`.
  Errors come as `{"errors":[{"type","title","message","code"}]}`.
- Test mode: a `duffel_test_` token only sees test resources and spends no money. Test searches return Duffel's
  sandbox airline "Duffel Airways" (`owner.iata_code` `ZZ`) with unrealistic schedules and prices, next to airline
  sandboxes that may be flaky.
- Search: `POST /air/offer_requests?return_offers=true&supplier_timeout=<ms>` (2.000-60.000 ms) with
  `{slices:[{origin, destination, departure_date}], passengers:[{type:"adult"}], cabin_class:"economy",
  max_connections:1}`. Offers expire (`expires_at`); `GET /air/offers/{id}` returns the latest price and must be called
  before collecting passenger details and payment.
- Money: offers, orders and refund quotes paid from the Duffel balance come in the organisation's billing currency
  (`total_currency`); a payment's amount and currency must equal the offer's or order's total.
- Offer fields used here: `total_amount`, `total_currency`, `expires_at`, `owner {name, iata_code, logo_symbol_url,
  conditions_of_carriage_url}`, `slices[].segments[] {origin, destination (airport objects with iata_code and
  iata_country_code), departing_at, arriving_at, marketing_carrier, marketing_carrier_flight_number,
  operating_carrier, passengers[].baggages[] {type: checked|carry_on, quantity}}`, `conditions.refund_before_departure`
  and `conditions.change_before_departure` (`allowed`, `penalty_amount`, `penalty_currency`), `payment_requirements
  {requires_instant_payment, price_guarantee_expires_at, payment_required_by}`, `passenger_identity_documents_required`,
  `supported_passenger_identity_document_types`, `passengers[].id`.
- Orders: `POST /air/orders` with `type:"instant"`, `selected_offers:[offerId]`, `passengers:[{id, title, gender,
  given_name, family_name, born_on, email, phone_number, identity_documents?}]`, `payments:[{type:"balance", currency,
  amount}]`; or `type:"hold"` without `payments` when `requires_instant_payment` is false, paid later with
  `POST /air/payments {order_id, payment:{type:"balance", amount, currency}}` before `payment_required_by` (latest
  price from `GET /air/orders/{id}`; errors `price_changed`, `schedule_changed`). The order carries
  `booking_reference` (PNR), `documents[] {type:"electronic_ticket", unique_identifier}` and `available_actions`.
  There is no idempotency key; `GET /air/orders?offer_id=` finds an order made from an offer.
- Cancellation: `POST /air/order_cancellations {order_id}` gives a quote `{id, refund_amount, refund_currency,
  refund_to (balance | card | voucher | awaiting_payment | airline_credits | arc_bsp_cash), expires_at}`;
  `POST /air/order_cancellations/{id}/actions/confirm` executes it; only the newest quote can be confirmed; only
  possible when the order's `available_actions` contains `cancel`, otherwise it goes through the Duffel dashboard.
- Places: `GET /places/suggestions?query=` returns airports and cities (`type`, `iata_code`, `name`, `city_name`,
  `iata_country_code`).
- Duffel asks that before and after booking the customer sees: "Your flight booking will be bound by the fare rules
  and Conditions of Carriage of the airline(s). The information you provide will be sent to the airline so they can
  process your booking." The passenger completes check-in with the airline.

## 1. Switch and configuration (flight-seat-inventory-service)

- `waylo.flight.duffel.access-token: ${DUFFEL_ACCESS_TOKEN:}`, `base-url: https://api.duffel.com`,
  `supplier-timeout-ms: 8000`, `request-timeout-ms: 15000`, `fx-buffer-percent: 0`, `allow-live: false`.
- The adapter bean exists only when `waylo.flight.paid-supplier.enabled` is true (default true) AND the token is not
  blank (`@ConditionalOnExpression` or a condition class). Compose gets two added lines on the seat service:
  `DUFFEL_ACCESS_TOKEN: "${DUFFEL_ACCESS_TOKEN:-}"` and `WAYLO_FLIGHT_PAID_SUPPLIER_ENABLED: "${DUFFEL_ENABLED:-true}"`.
- A `duffel_live_` token without `allow-live: true` stops startup with "Canlı Duffel anahtarı kapalı (D94: önce
  kullanıcı kararı)". Startup logs "Duffel adapter active (test mode)" once; the token is never logged.
- With the adapter off every endpoint behaves exactly as today (INTERNAL only).

## 2. Search and offers

2.1 `FlightOfferController` and the internal hold controller go through a new `FlightSupplierRouter`: search asks
INTERNAL and, when active, DUFFEL in parallel; offer and hold calls are routed by the offer id prefix (`DFL.` for
Duffel, anything else INTERNAL) or the hold's stored supplier. A Duffel failure or timeout never fails the search: the
INTERNAL offers come back, the response header `X-Waylo-Partial: DUFFEL` is set and one WARN is logged. Sorting stays
departure then price.
2.2 Duffel search: `max_connections` 1, economy, `adults` 1 (more stays 422 `PASSENGER_COUNT_UNSUPPORTED`), departure
later than now + the existing sales cutoff. Results are cached per (from, to, date, adults) for 2 minutes and capped at
the 40 cheapest offers.
2.3 Offer id: `DFL.` + base64url(duffelOfferId|tryTotal|supplierCurrency|supplierTotal|fxRate|fxDate|expiresEpoch) +
`.` + HMAC-SHA256 signature with the existing offer secret, so the TRY price cannot be altered by a client.
`expiresAt` = min(Duffel `expires_at` - 1 min, now + the INTERNAL offer TTL). `GET /api/flight-offers/{id}` re-prices
through `GET /air/offers/{id}`: a different TRY total gives 409 `FARE_CHANGED` with the new amount, a gone offer 409
`OFFER_EXPIRED`.
2.4 TRY price: TCMB `https://www.tcmb.gov.tr/kurlar/today.xml`, `ForexSelling` of the currency divided by its `Unit`,
date from `Tarih`. Cached 30 minutes and stored in a new table `fx_rates (currency, rate_date, forex_selling,
fetched_at)` so a restart keeps the last good rate. A rate older than 4 calendar days (weekends, holidays) or no rate at
all hides the Duffel offers and logs WARN; a rate is never invented. TRY total = supplier total x rate x (1 + buffer),
rounded UP to kuruş. Billing currency TRY means rate 1. The rate and its date travel with the offer and the hold.
2.5 `FlightOffer` gains nullable fields (INTERNAL fills them as one direct segment, `international` false):
`segments[] {flightNumber, carrierName, carrierIata, operatingCarrierName, departureAirport, arrivalAirport,
departureTime, arrivalTime}`, `stops`, `durationMinutes`, `airlineIata`, `airlineLogoUrl`, `conditionsOfCarriageUrl`,
`international`, `baggage {carryOn, checked}`, `refund {allowed, penaltyTry}`, `change {allowed, penaltyTry}`,
`supplierCurrency`, `supplierTotal`, `fxRate`, `fxDate`, `testAirline` (owner ZZ), `passengerFields` (subset of
`BIRTH_DATE`, `GENDER`, `EMAIL`, `PHONE`, `PASSPORT`; DUFFEL always the first four, `PASSPORT` when
`passenger_identity_documents_required`). `international` is true when any segment touches an airport whose
`iata_country_code` is not `TR`. `flightNumber` stays the first segment's number.
2.6 Places: `GET /api/flight-places?q=` (public, gateway route, at least 2 characters) returns our Turkish airports
that match first, then Duffel `places/suggestions` (airports and cities) when the adapter is active, as
`{iataCode, name, cityName, countryCode, type}`; Duffel answers cached for a day.

## 3. Hold, ticket, cancel (`DuffelFlightSupplier implements PaidSupplierAdapter`)

3.1 Table `supplier_holds` (flight-seat-inventory, new migration): id, supplier, idempotency_key unique,
order_correlation_id, principal_user_id, duffel_offer_id, duffel_order_id, duffel_passenger_id, passenger (given and
family name as ticketed, title, gender, born_on, email, phone; passport number kept only until the Duffel order exists (then NULL, only `passport_last3` stays for display; never logged; 08.12 ruling, V5 stores INTERNAL identity in plain text and is a separate SHGM matter)
numbers), itinerary snapshot json, airline, flight_number, departure/arrival airports and times, international,
currency TRY, total_amount TRY, supplier_currency, supplier_amount, fx_rate, fx_date, status `HELD | CONFIRMED |
CANCELLED | EXPIRED | TICKETING_UNKNOWN`, hold_expires_at, pnr, ticket_numbers, refund quote fields, version,
timestamps. Idempotency as for INTERNAL: the same key returns the same hold.
3.2 Hold: verify the token and its expiry, re-price (`GET /air/offers/{id}`, rule 2.3), validate the passenger (§5).
If `requires_instant_payment` is false, create a Duffel `hold` order at once (seats reserved without payment); else
keep a local hold only. `hold_expires_at` = min(now + 15 min, offer expiry, `payment_required_by`). `supplierNetAmount`
in the returned `FlightHold` = supplier amount converted with the hold's rate (TRY), plus the new nullable fields
`supplierCurrency`, `supplierAmount`, `fxRate`, `international`, `segments`.
3.3 Ticket (`issueTicket`, called by package-booking's confirm after payment):
1. `POST /internal/supplier-payouts` to payment-service (supplier `DUFFEL`, amount and currency of the supplier,
   key `duffel-ticket-{holdId}`): 422 `SUPPLIER_BALANCE_INSUFFICIENT` stops here, before any ticket.
2. Look up `GET /air/orders?offer_id=` (hold orders: `GET /air/orders/{id}`). Instant: if no order exists, re-price and
   `POST /air/orders` type instant paying the latest supplier total; hold order: `POST /air/payments` with the latest
   total. A supplier total above the held one gives 409 `FARE_CHANGED`; a lower one is paid and the customer price
   stays (the difference is logged on the hold).
3. Success: status CONFIRMED, PNR = `booking_reference`, ticket numbers = `documents[].unique_identifier`, airline
   name from `owner`.
4. Any failure after step 1: `POST /internal/supplier-credits` with the same amount (key
   `duffel-ticket-credit-{holdId}`) and the mapped error. A timeout or 5xx on the order call is NOT retried blindly:
   the hold becomes `TICKETING_UNKNOWN`, the next confirm call first checks `GET /air/orders?offer_id=`, and a WARN
   log names the hold for the admin.
5. Ticketing job (minute, fox verify102): a `TICKETING_UNKNOWN` hold with a Duffel hold order reads
   `GET /air/orders/{duffel_order_id}`: `paid_at` set with documents -> CONFIRMED; `paid_at` set without documents ->
   never failed early (D98, the airline may ticket late): at 30 minutes an admin warning ("Bilet gecikiyor" in
   `GET /api/admin/duffel-tickets`, WARN log), then hourly checks, the customer keeps "Biletiniz kesiliyor"; at 24
   hours the order is cancelled at Duffel (quote + confirm): done -> supplier credited with Duffel's refund_amount when
   refund_to=balance, customer refunded in full, "Biletiniz kesilemedi", FAILED; not cancellable or an error ->
   `TICKETING_REVIEW` in the same admin list, no automatic refund. `POST /api/admin/duffel-tickets/{holdId}/cancel-at-duffel`
   runs the 24-hour path at once. `awaiting_payment=true` and no `paid_at` -> pay again at most twice
   (latest total checked, higher = FARE_CHANGED), then FAILED at once: the hold order is cancelled
   (`order_cancellations` + confirm), the supplier balance credited back, and package-booking refunds the customer
   including the service fee and sends "Biletiniz kesilemedi". An instant order (no duffel_order_id) is still looked
   up by `offer_id`. Calls: POST /air/orders, POST /air/payments and a cancellation confirm time out after 90 s.
6. A failed supplier credit is not left to the admin: `supplier_credit_pending` is set and the job retries with the
   same key every run; ERROR is logged only the first time.
Error mapping: `offer_no_longer_available`, expired offer -> 409 `OFFER_EXPIRED`; `price_changed` -> 409
`FARE_CHANGED`; `schedule_changed` -> 409 `SCHEDULE_CHANGED`; Duffel balance too low -> 422
`SUPPLIER_BALANCE_INSUFFICIENT`; passenger validation -> 422 `PASSENGER_DATA_INVALID` (Duffel message kept in the
log, Turkish message to the user); 429, 5xx, timeouts -> 503 `SUPPLIER_UNAVAILABLE`.
package-booking already handles a failed confirm (single item: payment rolled back; package: the item is refunded
alone). Check that the flight service fee of a failed ticket is refunded too (Waylo failed, D81), and that the customer
gets the Turkish reason, e.g. "Bilet kesilemedi: uçuşun fiyatı değişti. Ödemeniz iade edildi."
3.4 Release (unpaid order cancelled or expired): Duffel hold order -> cancellation quote + confirm (refund 0); local
hold -> nothing at Duffel. Idempotent.
3.5 Customer cancel after ticketing (two steps, the customer sees the amount before agreeing):
- `GET /api/orders/{orderId}/items/{itemId}/cancel-quote` (owner only) -> package-booking ->
  `/internal/flight-holds/{id}/refund-quote` -> Duffel quote. Answer `{quoteId, refundTry, refundTo, expiresAt,
  supplierRefund, supplierCurrency}`. `refundTry` = paid ticket TRY x refund_amount / paid supplier amount, rounded
  DOWN to kuruş (the sale's rate, so FX moves never shrink or inflate a refund). The service fee is not refunded (D81).
  `refund_to = airline_credits`: `refundTry` 0 and the text "İade, havayolu kredisi olarak verilir; kod e-postayla
  gönderilir."
- `POST /api/orders/{orderId}/items/{itemId}/cancel {quoteId}` confirms that quote only; an expired or replaced quote
  gives 409 `REFUND_QUOTE_EXPIRED` ("İade teklifinin süresi doldu. Tutar yeniden hesaplandı, lütfen tekrar onaylayın.").
  After the confirm: `/internal/supplier-credits` for the supplier refund when `refund_to` is `balance`, customer refund
  of `refundTry` through the existing refund path, mail with the amount (and the credit code for airline credits).
- `cancel` missing from `available_actions`: 409 `CANCEL_NOT_AVAILABLE` ("Bu bilet çevrim içi iptal edilemiyor.
  Destek talebi açabilirsiniz.") and the order screen offers the support form.
- The INTERNAL rules do not apply to DUFFEL items: no 24 h free cancellation (D67/D70), no Waylo check-in (D71), no
  boarding QR. `GET /api/cancellation-policies` and the cards say "Havayolunun ücret kuralları geçerlidir" and show the
  offer's refund and change conditions.
3.6 Airline-initiated changes (Duffel webhooks) are out of scope; the admin sees them in the Duffel dashboard.

## 4. Money (payment-service)

- The customer pays TRY as today (ticket TRY + D81 fee), escrow per item.
- Successful ticket: the item's escrow is released in one step to a new ledger account `SUPPLIER_SETTLEMENT` (TRY value
  of the ticket); no commission, no partner payout row. The supplier ledger keeps the currency side (`TICKET_PAYOUT`
  from 3.3 step 1). A new payment-service migration if the account list is constrained in the database.
- Customer refund after a cancel: `SUPPLIER_SETTLEMENT` -> `CUSTOMER_REFUND` for `refundTry`, provider refund as
  today; supplier ledger `REFUND_CREDIT` for the supplier refund.
- Ticket failure: the existing confirm failure path (no settlement row is written).
- Admin "Tedarikçi bakiyesi": the DUFFEL account in the billing currency; in test mode the admin records a test top-up
  (reference "Duffel test bakiyesi"). The adapter's `supplierBalance()` returns our ledger balance (Duffel has no
  balance read in this contract).

## 5. Passenger data, notices, KVKK (web and mobile)

- DUFFEL offers ask, next to the name as on the ID: "Unvan" (Bay -> `mr`/`m`, Bayan -> `ms`/`f`), "Doğum tarihi"
  (18 or older on the departure day, else 422 `PASSENGER_AGE_UNSUPPORTED`, "Şimdilik yalnız 18 yaş ve üstü yetişkin
  yolcu için bilet alınabilir."), "E-posta" (the account's address by default; it must be the passenger's own),
  "Telefon" (E.164, +90 by default). When `passengerFields` has `PASSPORT`: passport number, issuing country, expiry
  (valid on the departure day; note "Bazı ülkeler en az 6 ay geçerlilik ister.").
- Names go to the airline in Latin capitals without Turkish letters (ç c, ğ g, ı i, İ I, ö o, ş s, ü u). The form
  shows "Bilette görünecek ad: CAGLAR OZTURK".
- Before payment (offer page) and on the order: "Uçuş rezervasyonunuz havayolunun ücret kurallarına ve Taşıma
  Koşullarına tabidir. Verdiğiniz bilgiler, rezervasyonunuzun işlenebilmesi için havayoluna iletilir." with the
  carrier's `conditionsOfCarriageUrl` as the link on "Taşıma Koşulları".
- KVKK: "Yolcu bilgileriniz biletin düzenlenebilmesi için Duffel Technology Ltd. (Birleşik Krallık) ve ilgili
  havayoluna aktarılır." with a link to a new public page `/ucus/yolcu-aydinlatma` (web) and the same text on mobile,
  modelled on `/bus/yolcu-aydinlatma`: data controller Waylo, purpose ticketing, data (name, birth date, gender,
  contact, passport when required), recipients (Duffel, the airline), legal basis KVKK md. 5/2-c, transfer abroad
  under KVKK md. 9, rights under md. 11.
- Test airline offers (`testAirline`) carry the badge "Test havayolu" so nobody mistakes them for real flights.
- API: `POST /api/orders/flight` and the flight item of a package order gain optional `passengerGender` (`MALE` |
  `FEMALE`, title derived: mr/ms), `passengerBirthDate`, `passengerEmail`, `passengerPhone`, `passportNumber`,
  `passportCountry`, `passportExpiry`; they travel in `HoldCommand` to the seat service. Required exactly when the
  offer's `passengerFields` say so (422 `PASSENGER_DATA_REQUIRED` naming the field); INTERNAL offers ignore them and
  keep today's identity fields for Waylo check-in.

## 6. Tax (D93)

- `FlightHold.international` and the order item's new `international` flag travel to pricing: `QuoteRequest` and
  `PreviewRequest` get an optional `international` (default false); when true no FLIGHT KDV row applies, `taxLines` is
  empty and `taxNote` = "Uluslararası taşımacılık KDV'den istisnadır (KDV Kanunu md. 14)." Order screens and the
  confirmation mail show the note instead of the lines. Domestic DUFFEL flights get KDV 20 % like INTERNAL ones.

## 7. Screens (web `/flights`, `/flights/offer`, orders; mobile flights tab, flight screens, order detail)

- Search: from/to fields use `/api/flight-places` (international destinations appear only when Duffel is active).
- Result card: airline logo and name, "Direkt" or "1 aktarma (IST, 1 sa 20 dk)", total duration, baggage ("Kabin
  bagajı", "23 kg bagaj" when known), "İade edilebilir (ceza 1.250,00 TL)" or "İade edilemez", price in TRY, the test
  badge. `X-Waylo-Partial` shows "Bazı havayollarına şu an ulaşılamadı."
- Offer page: segments, conditions, "Fiyat 102,40 USD üzerinden TCMB döviz satış kuru (51,0468, 08.12.2026) ile
  hesaplandı.", the passenger fields of §5, the notices, the countdown to `expiresAt`.
- Order detail: PNR, e-ticket numbers, segments, "Check-in işlemini havayolunun sitesinden yaparsınız.", and for a
  cancellable DUFFEL item the two-step cancel (refund amount, expiry countdown, confirm). No QR, no Waylo check-in.
- INTERNAL flights look and behave as today.

## 8. Tests (written by the workers, run by the architect)

- Unit, no network: request building and error mapping with recorded JSON under
  `src/test/resources/duffel/` (offer request, offer, instant order, hold order, payment, cancellation quote and
  confirm, errors `price_changed`, `offer_no_longer_available`, validation, 429, 5xx); TCMB parsing (Unit 100, stale
  rate hides offers, rounding up); offer token tamper and expiry; ticket order of steps (balance debit before the
  order, credit back on failure, idempotent confirm, `TICKETING_UNKNOWN` resolved through `offer_id`); refund math
  (proportional, rounded down, airline credits 0); passenger rules (18+, E.164, passport when required,
  transliteration); router (Duffel down -> INTERNAL only plus header); pricing `international` -> no FLIGHT KDV.
- Web and mobile unit tests for the pure helpers (transliteration, conditions text, FX note, stops text).
- Live acceptance `scripts/test-duffel.py` (architect runs it once the token exists): search IST-LHR and IST-AYT
  (Duffel Airways offers, TRY price, FX fields), offer re-price, hold with passenger data, pay with the TEST provider,
  PNR and e-ticket on the order, supplier ledger debit, international item without tax lines and with the note,
  domestic DUFFEL item with KDV 20 %, cancel quote then confirm (proportional TRY refund, supplier credit, fee kept),
  stale quote 409, adapter off (blank token) -> INTERNAL offers only. Prints PASS/FAIL lines and `RESULT n/m`; deletes
  nothing it did not create.

## 9. Flyway and routes

- flight-seat-inventory V6 (`supplier_holds`, `fx_rates`), package-booking V23 (item `international`, segments json,
  ticket numbers if missing), payment V17 (only if the ledger account list is constrained), pricing none.
- Gateway: `/api/flight-places/**` (GET, public) to the seat service; the two cancel-quote/cancel paths go to
  package-booking with the customer rules; `scripts/check-gateway-routes.py` stays clean; INFRA-REVIEW public routes
  list gets `/api/flight-places`.

## 10. Later (not in this contract)

Live mode and its costs (user decision), more than one passenger, children and infants, round trips (two slices),
seat maps and extra bags (Duffel services), schedule-change webhooks, Duffel Payments (customers pay Waylo's PSP;
Waylo pays Duffel from the balance).
