# FLIGHT-CHILDREN-CONTRACT (D115, 14.12.2026)

Families book flights: children (2-11) and infants (under 2, on a parent's lap) next to 1-9 adults, on Duffel and
INTERNAL offers. Builds on DUFFEL-PASSENGERS-BAGS-CONTRACT (D112: passengers list, seats per passenger, bags, groupTotal)
and FLIGHT-SUPPLIER-CONTRACT 10 (INTERNAL items with several passengers, one hold per passenger).

## 1. Search
- `GET /api/flight-offers?from&to&date&adults=1..9&childAges=8,4&infantAges=1&cabin=` (same on `/calendar` and on the
  offer GET used for re-pricing). `childAges`: 0-8 values, each 2..11; `infantAges`: each 0..1, at most one infant per
  adult; adults + children <= 9. Ages are on the travel date (round trips: the return date, Duffel rule). Out of range:
  422 `INVALID_PASSENGERS` ("Yolcu sayısı veya yaşları geçersiz."). Router cache key includes the ages.
- Duffel offer request passengers: N x `{"type": "adult"}`, then one `{"age": a}` per child and per infant, in that
  order (Duffel: under 18 give the age, not a type; an infant comes back as `infant_without_seat`). Offers carry
  `adults`, `children`, `infants` and `groupTotal` = Duffel total for everyone; `totalAmount` stays groupTotal / adults
  for one-type parties and is not shown for mixed parties (section 5).
- INTERNAL: a child pays the adult fare and takes a seat; an infant pays 0, takes no seat and no hold; offers need
  `availableSeats >= adults + children`; `groupTotal` = fare x (adults + children). (Architect default; the user may set
  a child or infant price later.)

## 2. Booking
- The passengers list (package FLIGHT item and `/api/orders/flight`) gains `type`: ADULT | CHILD | INFANT, in the order
  adults, children, infants. Every passenger needs a birth date that fits its type on the travel date (child 2-11,
  infant under 2, adult 12+): else 422 `PASSENGER_AGE_MISMATCH` ("Yolcunun yaşı seçtiğiniz yolcu türüne uymuyor.").
  Counts other than the offer's: 422 `PASSENGER_COUNT_MISMATCH` (D112).
- An infant sits with an adult: `infantOf` = the adult's index (default: first adult without an infant). Duffel order:
  that adult's `infant_passenger_id` = the infant's Duffel passenger id. INTERNAL: SHGM identity for everyone (infants
  have a TCKN too); the hold count is adults + children.
- Seats: adults and children only (`passengerIndex` of an infant: 422 `SEAT_NOT_FOR_INFANT`, "Kucaktaki bebek için
  koltuk seçilmez."). Bags: as Duffel offers them per passenger id (infants may get none).
- Service fee per seated passenger (adults + children), none for infants. Ticket numbers: one per passenger Duffel
  returns (infants usually get one). Order detail `flight.passengers[]` adds `type`.

## 3. Hold storage
- inventory `passengers_json` entries and package-booking `duffel_passengers_json` gain `type` and `infantOf`; no new
  column needed (JSON). INTERNAL items record infants in the item's passenger list without a hold.

## 4. API-DOCS.md
Search parameters, passenger `type`/`infantOf`, the three new error codes.

## 5. UI (app flights tab and `flight/[id].tsx`; web `/flights` and `/flights/offer`)
- Search form "Yolcular" sheet: "Yetişkin (12 yaş ve üzeri)", "Çocuk (2-11 yaş)", "Bebek (0-2 yaş, kucakta)" steppers
  (min 1 adult, infants <= adults, adults + children <= 9) and one age picker per child ("1. çocuğun yaşı") and per
  infant ("0" / "1"); summary on the field: "2 yetişkin, 1 çocuk, 1 bebek". The trip context (D106) keeps the counts.
- Results: for mixed parties the card shows the group total with "2 yetişkin, 1 çocuk, 1 bebek için" under it; one-type
  parties keep today's per-person line.
- Offer page passenger cards in order: "1. yolcu · Yetişkin", "3. yolcu · Çocuk", "4. yolcu · Bebek"; birth date required
  on child and infant cards; an infant card has "Kucağında seyahat edeceği yetişkin" (choice of adults without an
  infant). Seat tabs only for adults and children; bags per offered passenger. Error texts as above, formal Turkish.
- Order detail: passenger lines show the type ("Çocuk", "Bebek, kucakta").
- Pure helpers with jest and node:test: party validation, age-to-type on a date, default infantOf, payload order.

## 6. Done when
Gradle tests (offer request with ages, INTERNAL pricing and seat count, type and age checks, infant link in the Duffel
order, fee per seated passenger), jest and node:test, live in Duffel test mode: 1 adult + 1 child (8) + 1 infant (1),
ordered, paid, ticketed; an INTERNAL order with an infant; then the phone.
