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
