# DUFFEL-PASSENGERS-BAGS-CONTRACT (D112, 14.12.2026)

User 14.12 11:39: build the three proposed features in parallel. This contract covers two of them for Duffel flights:
several passengers with a cabin class, and extra checked bags. Today a Duffel offer is one adult, economy, no extras
(DUFFEL-ADAPTER-CONTRACT 2.2). Seats (SEAT-MAP-CONTRACT 6) stay and become per passenger.

## 1. Search
- `GET /api/flight-offers?from&to&date&adults=1..9&cabin=ECONOMY|PREMIUM_ECONOMY|BUSINESS|FIRST` (cabin default
  ECONOMY; same for `/calendar`). Duffel offer request: `passengers` = N x `{type: "adult"}`, `cabin_class` = the cabin
  in lower case. The router's search cache key includes adults and cabin.
- INTERNAL offers: the cabin filters the internal fares (ECONOMY or BUSINESS seats; other cabins give none).
- A Duffel offer for N adults: `groupTotal` = Duffel `total_amount` in TRY (the price of everyone), `totalAmount` =
  per passenger (`groupTotal / N`, half up, display only), `adults` = N, `cabin` = the offer's cabin. The
  `PASSENGER_COUNT_UNSUPPORTED` 422 for Duffel goes away for 1..9 adults.

## 2. Extra bags
- `GET /api/flight-offers/{offerId}/extras` (public, Duffel only; INTERNAL 404 `EXTRAS_NOT_AVAILABLE`), from Duffel
  `GET /air/offers/{id}?return_available_services=true`, `type: baggage` services only:
  `{ "currency": "TRY", "bags": [ { "id": "ase_...", "passengerIndex": 0, "segmentIndexes": [0, 1],
  "kind": "CHECKED", "maxWeightKg": 23, "maxQuantity": 2, "price": 1250.00 } ] }`
  `kind` CHECKED or CARRY_ON (Duffel `metadata.type`), `price` per piece in TRY converted like the fare (same FX
  token, buffer and rounding). No bag services: `bags: []`. The bags included in the fare stay as today's offer text.
- Booking sends `bags: [{id, quantity}]` on the Duffel flight item. The hold re-reads the offer's services: unknown id
  or quantity above the maximum -> 409 `BAG_UNAVAILABLE` ("Seçtiğiniz bagaj artık sunulmuyor. Lütfen yeniden
  seçin."). Bags add to the hold total like seats.

## 3. Passengers and booking
- The Duffel flight item carries `passengers: [...]` (one per adult, in order): first and last name as on the ID,
  title (MR/MRS/MS), gender, birth date, nationality, passport fields when the offer asks for them; e-mail and phone
  once for the lead passenger (Duffel gets the lead's e-mail and phone for everyone). The old flat single-passenger
  fields keep working for one adult.
- Seats become per passenger: `seats: [{segmentIndex, designator, passengerIndex}]` (passengerIndex default 0), at
  most one per passenger and segment, no seat twice. The seat map service is matched to that passenger's Duffel id.
- SupplierHold keeps all passengers (Flyway V11: `passengers_json`; the old single-passenger columns stay for old
  holds) and the services (`seat_services_json` grows to services of kind SEAT or BAG with quantity).
- With seats or bags there is no Duffel hold order (services are not allowed on hold orders): local hold, then the
  instant order at ticketing with all services and payment = offer total + services. Duffel refuses a service: one
  retry without services, the refused services' share goes back to the customer through the D110 settle-ticketed
  refund (rename seat refund to services refund where it shows; the mail says "Seçtiğiniz ek hizmetler (koltuk veya
  bagaj) havayolu tarafından onaylanmadı. Ücreti (₺X) kartınıza iade edildi.").
- One order item for the flight with all passengers (like INTERNAL items): amount = Duffel total + services; the
  flight service fee counts per passenger as for INTERNAL flights; ticket numbers one per passenger; cancellation
  quotes and refunds cover the whole Duffel order as today.

## 4. UI (app `flight/[id].tsx`, flights tab; web flights search and `flights/offer`)
- Search form: passengers 1..9 (exists for INTERNAL) and a cabin choice "Ekonomi | Business" (Premium ekonomi and
  First only when Duffel returns them; not in the form). Results show the cabin.
- Offer page for Duffel: one passenger card per adult ("1. yolcu", "2. yolcu", ...), lead card with e-mail and phone;
  the seat map gets passenger tabs like D107 (each passenger one seat per segment); "Ek bagaj" section after the
  seats: per passenger and option a stepper 0..maxQuantity with "23 kg valiz · ₺1.250" and the segments it covers;
  no bag services: the section is not shown. Totals: "Koltuk seçimi ₺X", "Ek bagaj ₺Y", service fee per passenger.
- Cart and order detail show passengers, seats and bags; texts formal Turkish.

## 5. Done when
Gradle tests (offer request with N adults and cabin, extras mapping, hold with passengers, seats per passenger, bags,
ticketing with services and the refused-services retry, package-booking passthrough), jest and node:test for the new
pure helpers, live in Duffel test mode: 2 adults business (if Duffel Airways offers it, else economy) with one paid
seat each and one extra bag, ordered, paid, ticketed with two ticket numbers; then the phone.
