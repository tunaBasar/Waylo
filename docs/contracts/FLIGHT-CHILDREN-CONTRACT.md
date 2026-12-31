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

## 7. Teens 12-17 (D119, 18.12.2026)
Duffel books every traveller under 18 by age, but our children stopped at 11 and a Duffel adult must be 18+, so a
family with a 12-17 year old could not book a Duffel flight at all (`PASSENGER_AGE_UNSUPPORTED`). From now on "Çocuk"
means 2-17 on both suppliers; infants and adults keep their rules.
- Search: `childAges` values 2..17 (was 2..11); everything else in section 1 stays (0-8 children, adults + children
  <= 9, ages on the travel date, the return date for round trips, 422 `INVALID_PASSENGERS`, ages in the cache key).
  The Duffel offer request keeps its shape: one `{"age": a}` per child after the adults.
- Duffel offers: the airline decides how it prices a 12-17 year old and Duffel may return that passenger with type
  `adult`. Our counts (`adults`, `children`, `infants`) and the passenger-id mapping at booking follow the ages we sent,
  never Duffel's returned `type`: an offer passenger with an `age` is CHILD (2+) or INFANT (under 2), one without an age
  is ADULT. Tests cover an offer whose 14-year-old comes back as type `adult`.
- Booking: type CHILD fits ages 2-17 on the age date (was 2-11), INFANT under 2, ADULT 12+ as before (INTERNAL adults
  still need no birth date). A Duffel ADULT stays 18+ (`PASSENGER_AGE_UNSUPPORTED`) with the new text "Bu uçuşta 18
  yaşından küçük yolcuları çocuk olarak ekleyin." (server and both clients). The package FLIGHT item (package-booking
  `FlightParty`) and saved travellers (D114, "fits this passenger card") use the same ranges.
- INTERNAL: unchanged rule, a child (now 2-17) pays the adult fare and takes a seat. Seats, bags and the service fee as
  section 2 (children are seated passengers).
- Hotel: discover, calendar and quote already take children aged 0-17 (D115 follow-up); the planner passes flight
  children 2-17 to the hotel step unchanged.
- UI (web and app, every party picker incl. the planner): "Yetişkin (18 yaş ve üzeri)", "Çocuk (2-17 yaş)", age
  pickers 2..17 ("1. çocuğun yaşı"); recent searches and the trip context accept the old 2..11 values and the new ones.
- API-DOCS.md: the ranges and the new text.
- Done when: Gradle tests (search accepts 12..17 and rejects 18 as a child, offer request with `{"age":14}`, offer
  mapping with a teen typed `adult`, CHILD age 15 accepted and Duffel ADULT age 15 rejected with the new text,
  INTERNAL child 15 at the adult fare, package FlightParty ranges), jest and node:test for the helpers and labels;
  live in Duffel test mode (1 adult + 1 child of 14) when the user runs the stack.

## 8. Child fare on Waylo's own flights (D124, 01.01.2027)
The user decided: on INTERNAL flights a child pays 75 % of the adult fare, an infant on a lap flies free. This replaces "a child pays
the adult fare" in sections 1 and 7. DUFFEL prices stay what the airline says.
- Child = passenger type CHILD, ages 2-17 on the travel date (section 7, D119). A 12-17 year old entered as an adult pays the adult fare.
- Child fare = adult fare x 75 / 100, rounded HALF_UP to the kuruş per child, never on the sum. The percentage is
  `waylo.flight.child-fare-percent` (env `WAYLO_FLIGHT_CHILD_FARE_PERCENT`, default 75, allowed 1..100).
- The seat service is the only place that computes it. `FlightOffer` gets `childFare` (INTERNAL: always filled, also for a party without
  children; DUFFEL: null). `groupTotal` = adults x totalAmount + children x childFare. `totalAmount` stays the adult fare per seat, so the
  calendar, sorting, price alerts and the signed offer id do not change.
- The hold request gets `passengerType` (null = ADULT). A CHILD hold is charged the child fare of the signed adult fare, the seat rule
  (a seat may be cheaper than the signed fare, never dearer) compares with the adult fare as before. INFANT never takes a hold.
- package-booking sends the type of the passenger, and nobody gets a child fare with a birth date that is not 2-17 on the travel date:
  422 `PASSENGER_AGE_MISMATCH`, every hold of the order released. One order item per seated passenger as before, so commission, taxes,
  promo, points, split shares and refunds follow the item amount. The service fee per seated passenger does not change.
- Web and app never compute 75 % themselves, they use `groupTotal` and `childFare`. Offer page and planner show how the total is made:
  "2 yetişkin x 1.699,00 TL, 1 çocuk x 1.274,25 TL, 1 bebek ücretsiz".
- Done when: Gradle tests (rounding, party totals, hold per type, percentage from the setting, adult posing as a child refused and holds
  released), node:test and jest for the texts, scripts/test-flight-child-fare.py live: search, order with 2 adults, child 8, teen 15 and
  an infant, amounts per item, payment, money rule, cancel with full refund, a split order, an adult typed as a child refused.
