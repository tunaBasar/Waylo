# TRIP-BUDGET contract (D141): "my five free days, 6.000 TL for everything, no matter where"

Persona z4 (nurse, Kayseri, 8-12 Feb, 6.000 TL, one person). Honest answer: a list of cities sorted by what Waylo knows
on those exact dates, each with its sum written out, and never a sum that looks complete when a part is unknown.

## 1. What is known and where it comes from
- Stay: the cheapest free room per city for the whole stay and the party (hotel-service, the same pricing as a quote:
  room type fits the group, inventory for every night, active rate plan; `RoomGroupSplit` for several rooms).
- Bus: our own trips origin to city on the first day and back on the last day (bus-service offers, cheapest per leg).
- Flight: our own flights (flight-service + seat inventory) origin to the city's airport, there and back, cheapest
  fare with the service fee per passenger. Duffel (foreign) prices are not known before a search: never summed.
- Nothing else (car, meals, transfers) is summed. Tours are not part of this list (their own search, D127).

## 2. Lines the customer reads (Turkish, English through t())
- Both known: "Trabzon: otel 4 gece 4.000 TL + otobüs gidiş dönüş 2.700 TL = 6.700 TL" (the cheaper of own bus and
  own flight; the other one as a second line "uçakla 8.838 TL").
- No own transport on those days: "Uzungöl: otel 4 gece 4.000 TL, yol hariç. Uçuşlara bakın." Never an "=" then.
- The origin city itself: "Kayseri: otel 4 gece 3.200 TL, yol gerekmez."
- Sort: cities whose known sum fits the budget first (cheapest first), then hotel-only cities whose hotel fits,
  then the rest marked "bütçenizi aşıyor". Budget is the total for the party, tax included, like the cart.
- Every line says "Fiyatlar şu an için, sepette yeniden hesaplanır."

## 3. Inputs (home tab "Tatil")
Exact check-in and check-out dates (calendar), party (adults, children ages), origin city (bus terminals and airports
merged into one city list), total budget in TL. The old nightly budget chips stay as a second choice ("gecelik"
label). One button "Nereye gidebilirim?" shows the list; a line opens the existing plan (/plan) with city, dates,
party and the transport choice filled (PlanContext / usePlan, no new flow).

## 4. One request per service, no N+1
New read endpoint in package-booking-service (it already calls hotel, bus and flight), public, rate limited:
`GET /api/trip-ideas?origin=&checkIn=&checkOut=&adults=&childrenAges=&budget=` answering
`{items: [{city, stay: {amount, nights, hotelId} | null, bus: {out, back, total} | null, flight: {out, back, total} | null,
known: "STAY_AND_BUS" | "STAY_AND_FLIGHT" | "STAY_ONLY" | "STAY_AT_HOME", sum | null, fitsBudget, origin}], missing: ["BUS" | "FLIGHT"],
pricedAt}`. Hotels down is 503 TRIP_IDEAS_UNAVAILABLE (no list), bad inputs 400 TRIP_IDEAS_INVALID.
It makes exactly three calls, in parallel:
- hotel-service `GET /internal/hotels/cheapest-stays?checkIn&checkOut&adults&childrenAges` one SQL over all cities
  (the discovery query with an N-night sum instead of one night), at most 60 cities.
- bus-service `GET /internal/bus-trips/cheapest?fromCity&outDate&backDate` one query over all destinations.
- flight-seat-inventory-service `GET /internal/flights/cheapest?city&outDate&backDate&adults&children`: one call to
  flight-service `GET /api/flights/city-connections` (own flights of the city both days) and one seat query for all
  those flights (not per flight); priced with the same cabin fares and child fare as the offer search.
- The FLIGHT service fee comes from pricing-service (cached there); without it the flights count as missing.
The merge is in memory by folded city name (goat's place alias table when it is in master).

## 5. Cache and failure
- Redis, key = all inputs, 5 minutes; the answer says `pricedAt`. The cart and quote always reprice.
- Timeout 2 s per call. A service that does not answer or errors is left out and listed in `missing`; the screen says
  "Otobüs fiyatları şu an alınamadı, toplamlar otobüssüz gösteriliyor." Lines then drop to "yol hariç", never an "=".
- Hotel-service down: no list, "Oteller şu an alınamadı, lütfen tekrar deneyin." (a list without stays says nothing).

## 6. Additions of 01.01.2027 (hog)
- Arrival: an outbound leg counts only when it leaves on the check-in day and arrives that day. If the cheapest arrives
  after midnight, the cheapest that arrives in time is taken; if none does, the cheapest is shown with
  "varış 9 Şubat 06.10" (a paid night would be lost). The way back leaves on the check-out day.
- Seats: bus and flight need free seats for the whole party on both legs. Children as the cart does it: own flights
  child 75 % (seat service `childFare`), lap infant free and no seat, service fee per seated passenger; bus every
  passenger has a seat at the trip fare. A test puts three list lines into the cart through the normal APIs and
  compares to the kuruş.
- Limits: gateway rate limit like the other public searches, nights 1..30, check-in today..330 days ahead.

## 7. Out of scope
Price calendars (cheaper on other days), Duffel prices, sharing links, tours in the same list.
