# SEAT-MAP-CONTRACT (D107)

Internal (Waylo inventory) flight offers show a top-down cabin seat map instead of a row of seat chips. Duffel offers show Duffel's seat map (section 6, D110).
App: `mobile/src/components/flights/SeatMap.tsx` + `mobile/src/features/flights/seatMap.ts`. Web: `frontend/src/components/flights/SeatMap.tsx` + `frontend/src/lib/seat-map.ts`. The two helper files hold the same pure logic.

## 1. Data
- `GET /api/seat-inventory/seats/{flightNumber}` (public): every seat `{seatNumber, seatType ECONOMY|BUSINESS, price, available}`.
- Seats this fare may take stay `allowedSeats` (offered cabin, available, price at most the per-passenger price). Booking request, pricing and FARE_CHANGED handling are unchanged.
- Nothing is invented: no exit rows, wings, galleys, legroom, extra-legroom badges or seat names. Only what the data has: row, letter, cabin, price, availability.

## 2. Layout
- `seatNumber` = row digits + letter (`12A`). Unparsable numbers are skipped.
- One cabin block per `seatType`, ordered by its first row (business before economy when it is in front).
- Columns = the letters that cabin uses, sorted. Aisle after the first half (ceil): `A B | C D`, `A B C | D E F`, `A | C`.
- Rows sorted by number; a missing seat in a row is an empty gap, so columns stay aligned.
- The row number sits in the aisle. Column letters above each block; an empty seat shows no letter of its own (the
  header and the accessibility label carry it), so the cabin reads like an airline plan, not a grid of letters.
- Seat cells are 44 dp in the app (the touch minimum; 40/44 px on the web), so more rows fit on one screen.
- Position: first or last column = pencere kenarı, columns next to the aisle = koridor kenarı, others = orta. Used only in the accessibility label.
- Cabin header: `Business` / `Ekonomi` and the price (`₺1.980` or `₺1.980 - ₺2.200` when prices differ).

## 3. Seat states (never colour only: every state also has a mark or text)
| State | Rule | Look | Tap |
|---|---|---|---|
| boş | available, allowed, not chosen | empty seat colour, border | assigns |
| seçili | chosen for the active passenger | filled primary, passenger number | clears to Otomatik |
| diğer yolcu | chosen for another passenger of this booking | tonal, that passenger number | disabled |
| dolu | `!available` | grey, cross mark | disabled |
| bu tarifeye dahil değil | outside `allowedSeats` | muted (low opacity), no mark | disabled |

Accessibility label: `Koltuk 4A, pencere kenarı, ekonomi, ₺1.980, boş` (state words: `boş`, `dolu`, `seçiminiz`, `2. yolcunun seçimi`, `bu tarifeye dahil değil`). Seat cells at least 44 pt (app) / 40 px (web), visible pressed and focus states.

## 4. Passengers
- Tabs, one per passenger: `1. yolcu` and their seat or `Otomatik`. One passenger: a single line, no tabs.
- Tapping a free seat assigns it to the active passenger, then the active tab moves to the next passenger without a seat (none left: stays).
- `Koltuğu otomatik ata` clears the active passenger's seat (seat chosen at ticketing).
- Legend under the tabs: Boş, Seçili, Diğer yolcu (only with 2+ passengers), Dolu, Tarifeye dahil değil.

## 5. Fit
A 3-3 cabin fits a 360 dp phone without horizontal scrolling (the app sizes seats from the measured width, min 44). Dark mode uses theme tokens only. Copy: Turkish, formal "siz", no emoji.

## 6. Duffel offers (D110, 14.12.2026)

A Duffel offer is one adult and at most one connection (DUFFEL-ADAPTER-CONTRACT 2.2), so one passenger and one or two
segments. The seat is optional: without one the airline assigns it at check-in (today's behaviour).

### 6.1 Source
`GET /air/seat_maps?offer_id=<duffel offer id>` (same transport and Duffel-Version as `DuffelClient`). One seat map per
segment (`segment_id`, `slice_id`); `cabins[] {cabin_class, deck, aisles, wings {first_row_index, last_row_index},
rows[] {sections[] {elements[]}}}`. Element `type`: `seat` (`designator`, `name`, `disclosures[]`,
`available_services[] {id, passenger_id, total_amount, total_currency}`), `bassinet`, `empty`, `exit_row`, `lavatory`,
`galley`, `closet`, `stairs`. A seat can be chosen only when it has a service for the offer's passenger
(`passengers[0].id`); no service = not available. Empty `data` or a Duffel error = the airline gives no seat map.

### 6.2 API (flight-seat-inventory-service, public, behind the gateway like `/api/flight-offers/**`)
`GET /api/flight-offers/{offerId}/seat-map` (our encoded offer id; INTERNAL offers: 404 `SEAT_MAP_NOT_AVAILABLE`, they
use section 1). Cached per Duffel offer for at most 60 s. No map from Duffel: 200 with `segments: []`.
```json
{ "offerId": "...", "currency": "TRY", "segments": [ {
    "segmentIndex": 0, "flightNumber": "ZZ1234", "departureAirport": "IST", "arrivalAirport": "AYT",
    "cabins": [ { "cabinClass": "ECONOMY", "deck": 0, "aisles": 1, "wingFirstRow": 12, "wingLastRow": 20,
      "rows": [ { "number": 12, "exitRow": false, "sections": [
          [ { "type": "SEAT", "designator": "12A", "available": true, "price": 0.00, "name": null, "disclosures": [] },
            { "type": "EMPTY" } ],
          [ { "type": "LAVATORY" } ] ] } ] } ] } ] }
```
- `type`: SEAT, EMPTY, BASSINET, LAVATORY, GALLEY, CLOSET, STAIRS. An `exit_row` element is not a cell: it sets the
  row's `exitRow` true. Unknown Duffel types become EMPTY.
- `number`: the row's seat number digits (null for a row without seats). `wingFirstRow`/`wingLastRow`: the row numbers
  at Duffel's wing indexes (null when Duffel sends no wings).
- `price` (TRY, only when `available`): the service `total_amount` converted with the offer token's FX rate and the
  same buffer and rounding as the fare (`TcmbFxService.toTry`). 0.00 = free seat. Unavailable seats: `price` null.
- `cabinClass` upper case (`ECONOMY`, `PREMIUM_ECONOMY`, `BUSINESS`, `FIRST`).

### 6.3 Booking
- Requests: the DUFFEL flight item (`PackageOrderCreateRequest` FLIGHT item and `FlightOrderCreateRequest`) gets
  optional `seats: [{segmentIndex, designator}]`, at most one per segment. INTERNAL offers: 422 `SEATS_NOT_SUPPORTED`
  (they keep `seatNumber`). package-booking passes `seats` to the hold (`FlightHoldClient.HoldRequest`), the inventory
  `HoldRequest`/`HoldCommand` gets `seats`.
- `DuffelFlightSupplier.hold`: reads the seat map fresh (not the cache), maps each designator to the passenger's
  service id and amount; missing or unavailable: 409 `SEAT_UNAVAILABLE`. The FARE_CHANGED check stays on the fare.
  `totalAmount` = fare + seats (TRY), `supplierAmount` = offer total + seat amounts. `FlightHold` gets
  `seats: [{segmentIndex, flightNumber, designator, price}]` and `seatsAmount`; `seatNumber` = the designators joined
  with " · " (one segment: `12A`).
- With seats there is no Duffel hold order (Duffel takes no services on hold orders): the hold is local, like a
  `requires_instant_payment` offer. At ticketing `createInstantOrder` sends `services: [{id, quantity: 1}]` and the
  payment amount offer total + seat amounts (supplier currency).
- Seat refused at ticketing (Duffel rejects the order because of the service, or the order comes back without it):
  retry once without services. Ticket issued: the hold records `seatsRefused`, the customer gets the seat amount back
  and only the rest is settled to the paid supplier (payment-service: one idempotent internal call, e.g.
  `settle-ticketed` with `{refundAmount}`; provider refund of that amount on the item, ledger balanced; with a
  discounted item the refund is the seat's share of the charged amount). The ticket mail says: "Seçtiğiniz koltuk
  havayolu tarafından onaylanmadı. Koltuk ücreti (₺X) kartınıza iade edildi; koltuğunuz check-in sırasında
  atanacak." Retry fails too: today's ticketing failure path.
- Storage: SupplierHold Flyway V10 (`seat_services_json` with segmentIndex, designator, serviceId, supplier amount, TRY
  amount; `seats_refused`). package-booking `order_items.seat_number` grows to VARCHAR(32) (new Flyway version) so
  `12A · 14C` fits. Duffel refund quotes after a cancellation stay as they are (the airline's amount).
- Service fee: per flight ticket as today, seats do not change it.

### 6.4 UI (app `src/app/flight/[id].tsx`, web `(customer)/flights/offer/page.tsx`, Duffel branch)
- Section "Koltuk seçimi (isteğe bağlı)" after the passenger card. Loading: skeleton. `segments: []` or an error: one
  line "Bu uçuşta koltuğunuzu havayolu check-in sırasında atar." and the booking goes on without a seat.
- One layout model for both sources: `seatMap.ts` / `seat-map.ts` get a `CabinLayout` type with two builders, from
  the internal seat list (sections 2 to 4, unchanged look) and from 6.2. `SeatMap` renders the layout.
- Two segments: tabs "İstanbul → Antalya · ZZ1234". Two decks: "Alt kat" / "Üst kat". Sections keep Duffel's
  aisles. Exit rows: a small "Acil çıkış" mark at both row ends. Wing rows: a thin side band labelled once "Kanat".
  Facilities are cells that cannot be pressed, icon plus label: LAVATORY "Tuvalet", GALLEY "Mutfak", CLOSET "Dolap",
  STAIRS "Merdiven", BASSINET "Bebek beşiği".
- Paid seats show the price on or under the seat (`₺450`), the legend adds "Ücretsiz" and "Ücretli". States as
  section 3; "dolu" = no service. One passenger, so no passenger tabs.
- Chosen seat: summary "Koltuk 14C · ₺450" (free: "Koltuk 14C · Ücretsiz"), the airline's `disclosures` under
  "Havayolunun notu" exactly as sent (not translated), and "Koltuğu kaldırın".
- Prices: the offer summary and the cart item show "Koltuk seçimi ₺X" and totals include it; the cart keeps the seats
  with their prices for display, the hold total is the truth. Errors: `SEAT_UNAVAILABLE` "Seçtiğiniz koltuk artık boş
  değil. Lütfen başka bir koltuk seçin." (the map reloads), `SEATS_NOT_SUPPORTED` cannot happen from the UI.
- Accessibility label adds "acil çıkış sırası" and the price: `Koltuk 14C, pencere kenarı, acil çıkış sırası,
  ekonomi, ₺450, boş`. Order detail: "Koltuk 12A · 14C" from the item's `seatNumber`.

### 6.5 Done when
Gradle: the seat map mapper with a recorded Duffel test-mode seat map (paid, free and unavailable seats, exit row,
wings, facilities), hold with seats (prices, SEAT_UNAVAILABLE, no hold order), ticketing with services and the
refused-seat retry, package-booking passthrough and the INTERNAL 422, payment-service refund-on-settle (idempotent,
ledger). jest and node:test for both layout builders. Live in Duffel test mode (Duffel Airways, owner ZZ): seat map,
a paid seat, order, ticket; `GET /air/orders/{id}` lists the seat service; emulator and browser walk.
