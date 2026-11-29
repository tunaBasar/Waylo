# Search and discovery contract (night shift 2026-11-29, board 33 A + B)

User direction 2026-11-27 (PRODUCT-DISCUSSION-NOTES.md): city is mandatory in hotel search; every place field (city,
bus terminal, airport) is a typeahead list ("An" -> tap "Ankara"); all Turkish airports are searchable by name; the
app opens with "pick the city you want to holiday in" and lists hotels with free rooms in the coming days (photo, stars,
score, nightly price), paged; after a hotel the user picks the days. This contract fixes the APIs the clients use.

Shared rule for every text match below: fold both sides like `hotel-service/.../util/PlaceNames.java` (trim, Turkish
letters to ASCII, lower case with Locale.ROOT, strip diacritics). Ranking: 0 exact match, 1 prefix of the whole field,
2 prefix of any word in the field, 3 contains (only when the query has 3+ characters). Ties: alphabetical. All endpoints
below are anonymous GETs (catalog browse paths in the gateway JwtAuthenticationFilter).

## 1. Airports (flight-service)
`GET /api/airports/search?q={text}&limit={n}`
- `q` required, 1..50 chars after trim, else 400 `INVALID_QUERY`. `limit` default 10, clamped to 1..20.
- Matches IATA code (exact IATA = rank 0), city and name. Response `ApiResponse<List<AirportResponse>>` (existing DTO).
- Reference data: a Flyway migration inserts every Turkish civil airport with scheduled passenger service (IATA, Turkish
  name with correct characters, city, country `Türkiye`, timezone `Europe/Istanbul`), `ON CONFLICT (iata_code) DO
  NOTHING`, and renames only the demo rows created by `scripts/seed-demo.py` (exact old ASCII values) to the Turkish
  spelling. The seed script uses the Turkish spellings from now on.

## 2. Hotel cities (hotel-service)
`GET /api/hotels/cities?q={text}&limit={n}`
- `q` optional (blank: all cities by `hotelCount` desc, then name), max 50 chars. `limit` default 10, clamped 1..50.
- Only publicly visible hotels (exactly the set `GET /api/hotels/search` can return). One row per folded city key;
  `city`/`country` = the most frequent stored spelling (tie: the spelling with Turkish characters, then alphabetical).
- Response `ApiResponse<List<CitySuggestion>>`, `CitySuggestion { city, country, hotelCount }`.

## 3. Bus terminals (bus-service)
`GET /api/bus-terminals?q={text}&limit={n}`: backward compatible. Without `q` unchanged (all active terminals). With
`q`: match terminal city and name, `limit` default 20 clamped 1..50, ordered by rank, city, name. The sales gate stays
(empty list while bus sales are closed). Clients build the city list from the distinct terminal cities.

## 4. Car branches (car-rental-service)
`GET /api/car-branches?q={text}`: backward compatible; optional `q` matches branch city and name with the ranking above;
the existing `city` parameter keeps working.

## 5. Hotel discovery (hotel-service)
`GET /api/hotels/discover?city={text}&adults={n}&from={date}&days={n}&page={p}&size={s}&sort={price|rating|stars}&minStars={n}`
- `city` required (400 `CITY_REQUIRED` when blank), matched like `/api/hotels/search`.
- `adults` default 2 (1..10, 400 `INVALID_GUESTS`), `from` default today in Europe/Istanbul (past: 400 `INVALID_DATES`),
  `days` default 30 (1..90), `page` default 0, `size` default 10 (1..50), `sort` default `price`.
- A hotel is listed only if at least one night in `[from, from + days)` is bookable for 1 room and `adults` guests:
  the same rules `AvailabilityService` applies to a 1-night stay starting that night (inventory left, open rate plan,
  occupancy fits, stay restrictions).
- `fromPrice` = the lowest price of such a 1-night stay in the window (exactly the amount a quote for that night would
  show, any rate plan); `fromDate` = that night; `availableNights` = number of bookable nights in the window.
- Response `ApiResponse<List<HotelDiscoveryItem>>` + header `X-Total-Count` (total hotels before paging).
  `HotelDiscoveryItem` = the public `HotelResponse` fields (incl. `averageScore`, `reviewCount`, `coverMediaId`) +
  `fromPrice { amount, currency }`, `fromDate`, `availableNights`.
- Sort: `price` = fromPrice asc; `rating` = averageScore desc (no reviews last); `stars` = starRating desc; ties by name.

## 6. Hotel calendar (hotel-service)
`GET /api/hotels/{id}/calendar?from={date}&days={n}&adults={n}&rooms={n}&childrenAges=...`
- Publicly visible hotels only (404 otherwise). `from` default today, `days` default 60 (1..120), `adults` default 2,
  `rooms` default 1.
- Response `ApiResponse<List<CalendarDay>>`, `CalendarDay { date, available, price { amount, currency } | null }`
  (+ the stay-restriction fields the availability model enforces for an arrival that night, if any, e.g. `minStay`,
  `closedToArrival`). `available`/`price` mean: a 1-night stay starting that night is bookable at that lowest price.
- Clients let the user pick check-in/check-out on this calendar, then load the exact offers with the existing
  availability call for that stay (prices for longer stays are not summed on the client).

## 7. Clients
- Mobile and web use one typeahead component per platform: debounced (250 ms) suggestions under the field, tap/click to
  select, keyboard and screen-reader accessible; a value must be selected from the list (an exact folded match of the
  typed text to a suggestion counts as selected).
- Hotel search: city required (from `/api/hotels/cities`). Flights: from/to airports (`/api/airports/search`, shown as
  "Ankara Esenboğa (ESB)", the IATA code is sent to the flight search). Bus: from/to cities (from
  `/api/bus-terminals?q=`). Swap button between from and to on flights and bus.

## 8. Favourite hotels (added 03:56, competitor parity: Booking/Airbnb wishlists)
crm-service (customer data): table `customer_favourite_hotels (customer_id, hotel_id, created_at, PK(customer_id,
hotel_id))`, at most 200 per customer (422 `FAVOURITES_LIMIT`). Customer endpoints (own data only):
`GET /api/favourites/hotels` -> `[{ hotelId, createdAt }]` newest first; `PUT /api/favourites/hotels/{hotelId}`
(idempotent add, 204); `DELETE /api/favourites/hotels/{hotelId}` (idempotent, 204). The hotel id is not validated
against hotel-service (clients show only hotels the public catalog returns and silently skip unknown ones).
Gateway: `/api/favourites`, `/api/favourites/**` -> crm-service (authenticated customers). Clients: a heart toggle
(accessible: "Favorilere ekle" / "Favorilerden çıkar") on hotel cards (hotel results, planner discover cards) and the
hotel detail header; guests are sent through the existing login gate and the favourite is added after login; a
"Favorilerim" screen/page (from the profile) lists the favourite hotels with the public hotel data (cover, stars,
city) and opens the hotel; empty state "Henüz favori oteliniz yok."

## 9. Budget filter for discover (added 04:34, students are the target users)
`GET /api/hotels/discover` gains optional `maxPrice` (decimal > 0, in the hotel currency; 400 `INVALID_PRICE` when <= 0
or not a number): only hotels whose `fromPrice.amount <= maxPrice` are listed, and `availableNights` / `fromDate` keep
their meaning (cheapest night in the window); `X-Total-Count` counts after the filter. Calendar unchanged. Clients
(mobile planner step 1 and the web planner card) offer a "Bütçe (gecelik)" choice: "Fark etmez" (default), "1.500 TL'ye
kadar", "3.000 TL'ye kadar", "5.000 TL'ye kadar"; the choice is part of the plan state and the results subtitle
("... · en fazla 3.000 TL/gece"); the empty state says "Bu bütçeyle seçtiğiniz dönemde boş oda bulunamadı." (04:47: was "önümüzdeki günlerde", wrong for
the "Ne zaman?" windows).

## 10. Flight low-fare date strip (added 04:47; Enuygun / Skyscanner style price strip)
Backend, flight-seat-inventory-service (public GET; the gateway already routes `/api/flight-offers/**`):
`GET /api/flight-offers/calendar?from=IST&to=ADB&start=2026-12-01&days=7&adults=1`
- `from`/`to`: IATA, trimmed and upper-cased exactly like `GET /api/flight-offers`; 400 `INVALID_AIRPORT` when not 3 letters.
- `start` required ISO date; `days` 1..31 (default 7); `start` before today in Europe/Istanbul, or a bad `days`, gives
  400 `INVALID_DATE_RANGE`. `adults` follows the offer search rule (only 1 supported, same exception and code).
- Response `ApiResponse<List<FareDay>>`, exactly one entry per day of `[start, start + days)` in date order:
  `{ "date": "2026-12-01", "minPrice": 1250.00, "currency": "TRY", "flights": 3 }`; a day without a sellable offer has
  `minPrice: null, currency: null, flights: 0`. `minPrice` is the lowest per-passenger `totalAmount` that
  `GET /api/flight-offers` would return for that date (same sellable rules, same cabin minimum, same money rounding), so
  the strip never shows a price the list does not; `flights` counts the sellable flights with at least one free seat.
- Day semantics must match the `date` search of flight-service (`FlightServiceImpl.search`: the day in the departure
  airport's time zone). Efficiency: one flight-service call for the whole window (`departureFrom`/`departureTo`) and
  one grouped seat query for all flight numbers of the window; no per-day or per-flight query loop. Parity test: over a
  fixture with several flights, cabins, sold-out and held seats and a flight in the past, every day's `minPrice` and
  `flights` equal what `searchOffers` gives for that date. Target < 100 ms for 7 days on the demo data.
Clients (mobile flights results, web flights results):
- A horizontal strip of 7 day chips above the offers: first day = max(today, selected date - 3). Chip text: short day
  and date ("Sal 01.12") and the price with the existing compact money formatter ("1.250 TL") or "Uçuş yok" (web
  files keep their ASCII style: "Ucus yok"). The cheapest day of the strip gets a small "En ucuz" mark, only when at
  least two days have a price and exactly one day has the lowest price (a tie marks nothing). The selected day is highlighted (`accessibilityState.selected` / `aria-current="date"`).
  Tapping a chip re-runs the normal search for that date with the same airports and passengers (route/query state
  updated the same way the search form does it, so back/refresh and the login return keep working).
- The strip loads after the offers in parallel and never blocks them: skeleton chips while loading, hidden on error.
- Accessibility: each chip is a button labelled like "Salı 1 Aralık, en düşük 1.250 TL" or "Salı 1 Aralık,
  uçuş yok", at least 44 pt; horizontal ScrollView on mobile, `overflow-x-auto` on web.
- Pure helpers (strip window, chip texts and labels, cheapest mark) with jest (mobile) and node (web) tests.

## 11. Bus low-fare date strip (added 04:53; Obilet shows the neighbouring days on bus results)
Backend, bus-service (public GET; the gateway already routes `/api/bus-trips/**`):
`GET /api/bus-trips/calendar?fromCity=Ankara&toCity=İzmir&start=2026-12-01&days=7`
- `fromCity`/`toCity` matched exactly like `GET /api/bus-trips` (same city matching helper); blank gives 400
  `INVALID_CITY`. `start` required; `days` 1..31 (default 7); `start` before today in Europe/Istanbul or a bad `days`
  gives 400 `INVALID_DATE_RANGE`.
- Response `ApiResponse<List<BusFareDay>>`, one entry per day of `[start, start + days)` in date order:
  `{ "date": "2026-12-01", "minPrice": 450.00, "currency": "TRY", "trips": 4 }`; a day without a sellable trip has
  `minPrice: null, currency: null, trips: 0`. With bus sales disabled every day is empty.
- Parity by construction: refactor `OfferService.search` into a window computation (one batch of trips, stops, fares,
  blocking tickets and terminals for the whole window, the same per-trip rules) that both the day search and the
  calendar use; the calendar groups the offers by the boarding stop's local date (`BusSettings.ZONE`). `minPrice` is the
  minimum `price` of that day's offers that have at least one available seat, `trips` counts those offers. The day
  search response must stay byte-for-byte the same (existing tests keep passing unchanged). Parity test over a fixture
  with multi-stop trips, a sold-out trip, a trip inside the sales-close window, an inactive bus and a trip crossing
  midnight. Target < 100 ms for 7 days on the demo data.
Clients: the bus results on mobile (bus tab) and web (customer bus page) show the same 7-day strip as section 10, with
"Sefer yok" ("Sefer yok" on web too) instead of "Uçuş yok" and labels like "Salı 1 Aralık, en düşük 450 TL" /
"Salı 1 Aralık, sefer yok". Reuse the section 10 strip component (make the empty text a prop) instead of copying it.
Tapping a chip re-runs the bus search for that date through the same state path as the search form (the G12 login
return state and the URL query of the web bus page keep working). Strip prices never understate: round up to whole TL
(`Math.ceil`), in both the flight and the bus strip.

## 12. Recent searches (added 04:53; Obilet and Enuygun show "Son aramalar" under the search form)
Client-only, both apps, for the hotel, flight and car search forms (the bus form follows later, it is being changed by
another lane now). Not the planner.
- Saved when a valid search is run from the form (the same moment the search request is sent), newest first, at most 5
  per vertical, de-duplicated on the search fields (the same search moves to the front). Stored on the device only
  (mobile: AsyncStorage key `waylo.recentSearches.v1`, through a small storage module like `features/cart/storage.ts`;
  web: localStorage key `waylo.recentSearches.v1`), one JSON object per vertical. Never stores passenger names,
  identity numbers, prices or tokens.
- Fields: hotel {city, checkIn, checkOut, rooms, adults, childrenAges}; flight {from, to, fromLabel, toLabel, date};
  car {pickupBranchId, returnBranchId, pickupLabel, returnLabel, pickupAt, returnAt}. Entries whose first date is
  before today are dropped when read; malformed storage is ignored (treated as empty) and overwritten on the next save.
- UI under each form: a "Son aramalar" label, then chips (mobile: horizontal ScrollView; web: wrapping row; web keeps
  the ASCII style of its files, "Son aramalar"). Chip text: hotel "İstanbul · 6-8 Ara · 2 yetişkin", flight
  "IST → ADB · 6 Ara", car "Antalya Havalimanı · 6 Ara 10:00". Accessibility label "Son arama: İstanbul, 6-8 Aralık, 2
  yetişkin" etc., button role, at least 44 pt. Tapping a chip fills the form with those values and runs the search.
  A "Temizle" text button clears that vertical's list. Nothing is rendered when the list is empty.
- Logout clears all recent searches (shared devices). Guests can have recent searches too.
- Pure helpers (add/dedupe/limit, drop past entries, chip texts and labels, parse of malformed storage) with jest
  (mobile) and node (web) tests.

## 13. Recently viewed hotels (added 05:07; Booking shows "Son baktığınız oteller")
Client-only, both apps. Recorded when a hotel detail page opens (mobile `/hotel/[id]` and `/plan/hotel/[id]`, web
customer hotel page and `/plan/hotel/[id]`): `{ hotelId, name, city, coverUrl | null, viewedAt }`, newest first, at most
10, de-duplicated by hotelId (a new view moves it to the front). No prices (they change), nothing personal. Device only
(mobile AsyncStorage `waylo.recentHotels.v1`, web localStorage `waylo.recentHotels.v1`); malformed storage = empty;
cleared on logout together with the recent searches (section 12).
- Mobile: on the hotels tab form view, under the recent searches, a "Son baktığın oteller" row of small cards (cover or
  the existing PhotoFallback, name, city) in a horizontal ScrollView; tapping opens the hotel detail with the dates and
  guests currently in the form. Accessibility label "Son baktığın otel: {name}, {city}".
- Web: on the customer home page under the planner card, "Son baktigin oteller" as a row of cards linking to the hotel
  page the way the existing hotel links do (default dates of that page). Nothing rendered when empty.
- Pure helpers (add/dedupe/limit, parse) with jest/node tests.

## 14. Search state in the URL on the web hotel and bus pages (added 05:07)
The web flights page already keeps its search in the URL; the hotel and bus pages keep it in component state, so a
refresh, the back button, a shared link and the guest login return (heart, header login) lose the results. Both pages
write the search to the query string when a search runs (`router.push`, the same keys the page already reads for its
prefill, plus the guests on the hotel page) and run the search from the query on load. The bus page's low-fare strip
chips and recent-search chips go through the same path. The bus page gets the recent searches of section 12 (bus:
`{fromCity, toCity, date}`, chip "Ankara → İzmir · 6 Ara", web ASCII style "Ankara -> Izmir" is not needed: keep the
city names as they are, only the arrow may be "->"), added to the existing web recent-searches module.

## 15. Client "today" is the Europe/Istanbul day (added 08:07, night shift D38)

Found live with a browser in America/Los_Angeles (device date 28.11 while Istanbul is already 29.11): the web planner
sent `from=2026-11-28` and showed the raw backend text "from cannot be in the past", and the flight strip was hidden
(calendar 400). The backend validates business dates against today in Europe/Istanbul (discover, hotel calendar, flight
and bus calendars, searches); the clients used the device date. Any device behind Istanbul time hits this near
midnight (a student in Germany 23:00-24:00, everyone in the Americas in their afternoon and evening).
Rules for both clients:
- One helper gives today as the Istanbul calendar day (fixed UTC+3, Turkey has no DST since 2016; mobile already does
  this in planWindow and format.ts): web `todayIso()` in frontend/src/lib/hotel-stay.ts returns the Istanbul day (all its
  customer callers then agree), mobile a new `istanbulTodayIso()` next to isoDate in src/features/dates.ts.
- Every API-bound "today" in the customer flows uses it: planner windows and the hotel calendar start, the strip start
  (`stripStart(selected, today)`) on the flights and bus results and on the planner legs, the minimum date of the web
  flight and bus date inputs, and the web hotel search defaults.
- The web planner maps an `INVALID_DATES` / `INVALID_DATE_RANGE` answer to Turkish text instead of showing the server
  message ("Secilen tarih gecmiste kaldi. Lutfen tarihi yenileyin." in the ASCII style of the file).
- Tests: the helper at 20:59Z and 21:00Z (the Istanbul day turns over at 21:00 UTC), with a device time zone behind and
  ahead of Istanbul where the test setup allows it.
