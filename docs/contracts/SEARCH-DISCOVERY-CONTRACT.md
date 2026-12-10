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
- `city` optional since 30.11 (section 20.2): blank or missing means every public hotel. Before that it was required
  (400 `CITY_REQUIRED`). Matched like `/api/hotels/search`.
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
- Mobile: on the hotels tab form view, under the recent searches, a "Son baktığınız oteller" row of small cards (cover or
  the existing PhotoFallback, name, city) in a horizontal ScrollView; tapping opens the hotel detail with the dates and
  guests currently in the form. Accessibility label "Son baktığınız otel: {name}, {city}".
- Web: on the customer home page under the planner card, "Son baktığınız oteller" as a row of cards linking to the hotel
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

## 16. Turkish spelling of province names (added 30.11, user approval 09:57 for B7, D43)

The 22 legacy hotels (no organization), the Waylo Seed Organization and two partner organizations store cities in ASCII
("Istanbul", "Izmir", "Nevsehir", "Mugla"), the renamed demo hotels in Turkish ("İstanbul", "İzmir", "Nevşehir"); bus
terminals and car branches use "Istanbul" too. Search folds Turkish letters, so both spellings are found, but lists and
cards show both. The user approved renaming to the Turkish spelling without touching publication approval.
- One list of the 81 province names in their Turkish spelling (Adana, Adıyaman, Afyonkarahisar, Ağrı, ... İstanbul,
  İzmir, ... Şanlıurfa, Şırnak, Düzce; "Hakkari" without a circumflex) per service as a small static helper
  `TurkishProvinces.canonical(String)`: when the folded input (the service's existing PlaceNames-style fold: trim, Turkish
  letters to ASCII, lower case with Locale.ROOT, diacritics stripped) equals the folded form of a province, return the
  Turkish spelling, else return the trimmed input unchanged (districts such as Bodrum or Göreme stay as typed).
- hotel-service: applied wherever a hotel's city is written (create, partner edit / content revision, and when a revision
  is applied), plus a new Flyway migration that rewrites existing `hotels.city` values whose folded form is a province
  (pure SQL folding with translate/lower; no publication status, revision or audit row changes).
- bus-service (`terminals.city`) and car-rental-service (`branches.city`): the same helper on create/update and a new
  migration for existing rows.
- API responses are unchanged apart from the spelling. Tests: the helper (ASCII, upper case, already Turkish, districts,
  blank, null) and the write paths; the migrations are checked live by the architect.
- City filters fold Turkish letters everywhere (added 10:27): the bus trip search (`fromCity` / `toCity` against the
  terminal city) and the car branch filter (`/api/car-branches?city=`) compare the folded forms like the hotel search,
  so "Nevsehir", "nevşehir" and "NEVŞEHİR" find "Nevşehir". The seed scripts use the Turkish spelling and match existing
  terminals by the folded city and name, so re-running them after the migration stays idempotent.
- Airports (flight-service, added 30.11 13:30, same B7 approval): V4 inserted the 55 Turkish airports in Turkish but
  kept older rows (`ON CONFLICT DO NOTHING`) and renamed only exact old seed values, so local rows such as SAW
  ("Sabiha Gokcen Airport", "Istanbul", "Turkey") and DLM ("Dalaman Havalimani", "Mugla", "Turkey") stayed in ASCII
  and show in the airport typeahead. A new migration gives every row whose `iata_code` is in the V4 list and whose name
  has no Turkish letter (ASCII only) or whose country is "Turkey" the V4 values (name, city, `Türkiye`); rows already in
  Turkish, foreign airports and codes outside the list are untouched. Flights and orders refer to airports by IATA code,
  so nothing else moves.
  Test: the architect checks live that the 5 local ASCII rows (SAW, TZX, DLM, GZT, VAN) read like V4 (for example
  "İstanbul Sabiha Gökçen Havalimanı, İstanbul" and "Muğla Dalaman Havalimanı, Muğla"), that the other Turkish rows
  and the foreign rows did not change, and that a second start is a no-op (Flyway runs it once).

## 17. Photo credits on every public hotel photo (added 30.11, user approval 09:57 for B4, D45)

28 of the demo hotel photos come from Wikimedia Commons, most under CC BY-SA, which needs the author and licence next
to the photo. The gallery of the hotel page already shows the media `credit` (the `rightsNote` of an APPROVED LICENSED
photo). Cards that show a cover photo do not. The user accepted a credit caption under each photo plus CREDITS.md.
- hotel-service: every public hotel response that carries `coverMediaId` (hotel detail, list, search, discover) also
  carries `coverCredit`: the credit of that media by the same rule as `PublicMedia.credit` (null for OWNED or
  PARTNER_ATTESTED photos and when there is no cover). One lookup per page of results, no N+1.
- Web and mobile: every card or hero that shows a cover photo shows `Fotoğraf: <author> · <licence> · Wikimedia
  Commons` (the credit text, with the "Fotoğraf:" prefix not doubled) in a small single line under the photo,
  truncated with the full text available (web `title`, mobile `accessibilityLabel`/full text on long press is not
  needed: numberOfLines 1 is enough). Places: web hotel search and discover cards, the planner hotel cards and hotel
  hero, recently viewed hotels; mobile hotels tab cards, planner cards and hero, recently viewed hotels. The existing
  gallery captions stay.
- Data: the Commons "Artist" field sometimes holds a sentence ("This Photo was taken by Wolfgang Moroder . Feel free
  to use my photos, but please mention me as the author ..."). The photo generator keeps a small override map from
  such texts to the author's name ("Wolfgang Moroder"), `manifest.json` and `scripts/demo-media/hotels/CREDITS.md` are
  regenerated or corrected for those entries, and `scripts/seed-demo.py` builds the note from the cleaned author. The
  architect fixes the existing rows of the local database once.
- A root `CREDITS.md` lists the third-party assets the apps ship or show: the demo hotel photos (licences summarised,
  pointing to `scripts/demo-media/hotels/CREDITS.md` for the per-file list) and the bundled fonts and icon sets with
  their licences, taken from the actual packages (no guessed licences).

## 18. Price alerts for flight and bus routes (added 30.11 11:35, D46; Hopper, Skyscanner and Enuygun "fiyat alarmı")

Students book when the price is low. A customer watches one route on one date and is told when the lowest price drops.

### 18.1 Data and API (crm-service, next to favourites, section 8)
- New migration (next free crm version): table `price_alerts`: id uuid pk, customer_id uuid not null, vertical varchar(8)
  (FLIGHT | BUS), origin varchar(64), destination varchar(64) (flights: IATA codes upper case; buses: the city as
  typed, trimmed), origin_key / destination_key varchar(64) (folded: trim, Turkish letters to ASCII, lower case),
  travel_date date not null, adults int not null default 1, currency char(3), baseline_price numeric(12,2),
  last_price numeric(12,2), last_notified_price numeric(12,2), status varchar(12) not null (ACTIVE | EXPIRED),
  last_checked_at timestamptz, created_at / updated_at timestamptz not null; unique (customer_id, vertical, origin_key,
  destination_key, travel_date, adults).
- Gateway routes `/api/price-alerts` and `/api/price-alerts/**` to crm-service, customers only (the favourites access
  rule: identity from the gateway headers, other roles 403, anonymous 401).
- `GET /api/price-alerts`: own alerts, ACTIVE first (travel date ascending), then EXPIRED of the last 30 days; fields
  {id, vertical, origin, destination, travelDate, adults, currency, baselinePrice, lastPrice, lastNotifiedPrice,
  status, lastCheckedAt, createdAt}.
- `POST /api/price-alerts` {vertical, origin, destination, travelDate, adults?}: 201 with the alert; the same key again
  returns 200 with the existing alert (an EXPIRED one is not revived: 400). 400 `PRICE_ALERT_INVALID`: unknown vertical,
  blank or equal (folded) places, flights adults outside 1..9, buses adults other than 1 (missing = 1), travel date
  before today (Europe/Istanbul) or more than 330 days ahead. 422 `PRICE_ALERT_LIMIT` with 10 ACTIVE alerts. On create
  the current minimum is read once (best effort, failure = null) and stored as baseline_price and last_price.
- `DELETE /api/price-alerts/{id}`: 204; another customer's id 404.

### 18.2 Checking job (crm-service)
- `@Scheduled` every 30 minutes (`waylo.price-alerts.check-ms`, initial delay 2 minutes), at most 200 alerts per run,
  oldest `last_checked_at` first (nulls first). Alerts whose travel date is before today (Istanbul) become EXPIRED.
- Current minimum per passenger, the same number the results show: flights `GET /api/flight-offers/calendar?from=&to=
  &start=<travelDate>&days=1&adults=<n>` (flight-seat-inventory-service), buses `GET /api/bus-trips/calendar?fromCity=
  &toCity=&start=<travelDate>&days=1` (bus-service), through Feign by service name like crm's other clients. A 5xx or a
  timeout skips the alert in this run; a 4xx only updates last_checked_at.
- No baseline yet and a price exists: baseline_price = last_price = price, no notification.
- Drop: reference = last_notified_price, else baseline_price. When price <= reference - max(reference x 5 %, 25.00)
  write an outbox event and set last_notified_price = price. last_price = the current minimum (null when nothing is on
  sale) on every successful check. Nothing else notifies (no rise, no "sold out" message).
- Outbox event, topic `price-alert-events`, key customerId: {eventId, eventType PRICE_DROPPED, customerId, alertId,
  vertical, origin, destination, travelDate, adults, oldPrice (the reference), newPrice, currency, occurredAt}.

### 18.3 Notification (notification-service)
- A listener on `price-alert-events` like FriendEventListener (idempotent by eventId, errors go to retry and DLT): one
  PUSH notification row, which also shows in the in-app list. Subject "Fiyat düştü: IST → AYT, 12 Aralık" (buses: the
  city names); body "En düşük fiyat kişi başı 1.650,00 TL'den 1.480,00 TL'ye indi." plus the web search link on its
  own line (`{app-base-url}/flights?from=IST&to=AYT&date=2026-12-12&adults=2`, buses `/bus?from=..&to=..&date=..`,
  the keys the web bus page reads).
  No e-mail.

### 18.4 Clients
- Web (ASCII Turkish like the other pages): under the results of /flights and /bus (only after a search ran) a button
  "Fiyat alarmi kur" for exactly that search (flights with its adults). Logged in: POST; texts "Fiyat alarmi kuruldu.
  Fiyat duserse bildirim gelir." / "Bu arama icin alarminiz zaten var." / the limit text "En fazla 10 aktif fiyat
  alarminiz olabilir." / errors. Guest: login, then back to the same search (the existing return pattern). A page
  /price-alerts "Fiyat alarmlarim" in the customer menu: route, date, passengers, "Ilk fiyat" and "Simdi" (or
  "Satista yok"), status ("Aktif", "Suresi doldu"), "Aramayi ac" (the search URL) and "Sil".
- Mobile (correct Turkish): the same button under the results of the flights and bus tabs (guest: login and back) and
  a "Fiyat alarmlarım" screen opened from the account (Hesap) tab with the same rows; deleting asks nothing, it is
  undoable by creating the alarm again.
- Tests: crm (create, idempotent repeat, each validation, limit, delete, foreign 404, list order; job: baseline,
  drop below and above the threshold, the second drop measured from last_notified_price, expiry, 5xx skip, event
  payload), notification (subject and body texts, idempotency), web node tests and mobile jest for the pure helpers
  (alert from a search, texts, list row formatting).

## 19. Mobile date pickers use the Istanbul day (added 30.11 12:00, extends section 15 / D38)
Section 15 moved the clients' "today" to the Europe/Istanbul day but left the mobile date pickers and
`validateStayDates` on the device day: a phone ahead of Istanbul (e.g. in the Gulf at 22:00 Istanbul time) could not pick
today's Istanbul date, a phone behind could pick yesterday and got empty results. Mobile now uses one helper
`istanbulToday(): Date` (local midnight of `istanbulTodayIso()`) for: the minimum of every date-only picker (flights,
bus, hotels check-in; check-out stays check-in + 1), the initial dates of those tabs, `validateStayDates`, the planner's
"Ne zaman?" windows (`planWindow`) and `shiftDate`. Date-time pickers of car rental keep the instant "now" (an instant
is the same everywhere). Jest tests run with a fixed clock for a device 5 hours ahead and 8 hours behind Istanbul.

## 20. The public hotel catalogue lists only hotels that can be sold (added 30.11 12:45, D48)
Found live 30.11 12:36: web `/hotels` before a search said "34 Tesis" and listed, first of all, legacy rows from the
first seed (11 Oct, before organisations existed: "Waylo Grand Hotel", "Grand Waylo Hotel", three "Waylo Grand
Istanbul", "London Bridge Suites", "Le Parisien Hotel", "Dubai Marina Resort", ...). None of them can be booked:
`AvailabilityService` never offers a hotel without an organisation and they have no room types. Test fixtures with only
past stock were listed too. Every card said "Fiyat icin tarih secin", so a guest could pick dates for a hotel that can
never be sold.

### 20.1 Public projection (hotel-service)
- `HotelServiceImpl.filterPublic` keeps only PUBLISHED + active hotels whose organisation is ACTIVE. Hotels with
  `organization_id IS NULL` are no longer public (the legacy pass-through is removed). When the active organisation
  lookup fails, the result is empty (fail closed, as for organisation hotels today).
- This changes every public read that uses the projection: unscoped `GET /api/hotels`, both `/search` variants,
  `/cities`, `/discover`, `GET /api/hotels/{id}` for non members (`isPublic`), the calendar and the anonymous child
  reads. Member and ADMIN reads, holds, confirm, release and existing orders are unchanged (they never used it).
- No data is changed or deleted. HOTEL-PUBLICATION-CONTRACT section 3.4 gets the same rule.

### 20.2 Discover without a city
`GET /api/hotels/discover`: `city` optional. Missing or blank means every public hotel; everything else is unchanged
(window, `adults`, `sort`, `minStars`, `maxPrice`, paging, `X-Total-Count`). `CITY_REQUIRED` is no longer returned.

### 20.3 Web `/hotels` before a search
- Without a search in the URL the list comes from `GET /api/hotels/discover?adults=2&days=30&size=50&sort=price`
  (no city) instead of `GET /api/hotels`: only hotels with a bookable night in the next 30 days.
- Each card keeps photo, credit, stars, score and heart, and shows "Gecelik <fromPrice>'den baslayan" with a small
  "2 kisi, 1 gece" line instead of "Fiyat icin tarih secin". The header count is `X-Total-Count`.
- The text filter and star chips keep filtering the loaded list on the client. Load error: the existing error and
  retry. Empty: "Su an satista otel yok."
- Mobile has no list before a search (the planner already uses discover), so nothing changes there. (Changed at
  13:10, see 20.5.)

### 20.4 Tests
- hotel-service: an org-less PUBLISHED hotel is missing from the unscoped list, `search`, `isPublic` and discover; the
  auth-down fallback returns an empty list; discover without a city returns hotels of two cities and pages them;
  tests that expected legacy hotels to be public are rewritten to the new rule (not deleted).
- web node test: the landing discover query string (no city, adults 2, days 30, size 50, sort price).
- Live (architect): `GET /api/hotels` lists no org-less hotel; discover without a city lists the bookable demo hotels;
  the `/hotels` landing shows prices and no hotel that search could never return; `test-public-projection.py` passes.

### 20.5 Mobile hotel search screen before a search (added 30.11 13:10, parity with 20.3)
- Under the search form and below the recent searches / recently viewed sections, a section "Satıştaki oteller"
  lists up to 10 hotels of `GET /api/hotels/discover?adults=2&days=30&size=10&sort=price` (no city): cover photo and
  credit, name, city, stars, "Gecelik ₺1.300,00'den başlayan" and a small "2 kişi, 1 gece".
- Tapping a card opens the hotel page with the dates and guests currently in the form (as the recently viewed cards
  do). Each card is one button named "<name>, <city>, gecelik <price>'den başlayan".
- Loading shows a quiet spinner; an error or an empty answer hides the section (no banner, the form keeps working).
  The section is not shown while search results are on screen.
- `discoverQueryString` takes an optional city (the planner's query string stays byte-identical). Jest: the query
  without a city and the card label/price texts.
- Added 15:05 (parity with the result cards): each card also shows the review score chip (`scoreText`, only with
  reviews) and the favourite heart (`HeartButton`, `returnTo="/hotels"`, floating like the result cards).

## 21. Price of the stay on dated hotel search results (added 30.11 12:45, D49)
Booking, Enuygun and Obilet show the price for the chosen dates on every result. Waylo showed no price: web said
"Musaitlik ve fiyatlari gor", mobile "Oda fiyatlari otel detayinda gosterilir". The dated search already computes the
availability of each hotel to filter the list, so the cheapest offer is known at no extra cost.

### 21.1 API (hotel-service)
`GET /api/hotels/search` with `checkIn` and `checkOut`: every result additionally carries
`cheapestOffer { totalAmount, currency, nights, roomTypeName, ratePlanName, mealPlan, cancellationPolicy,
freeCancellationDaysBefore }`. It is the offer with the lowest `totalAmount` in that hotel's
`AvailabilityService.getAvailability(...)` result for exactly the requested stay (rooms, adults, children ages),
ties broken by the availability order. So the amount equals the cheapest option on the hotel page for the same query.
The undated variant, the unscoped list and discover carry no `cheapestOffer` (absent or null). Availability is still
computed once per hotel (no second pass). The order of results is unchanged.

### 21.2 Clients
- Web `/hotels` search results: "<nights> gece, toplam <totalAmount>" (bold amount) and, under it, the meal plan label
  (`MEAL_PLAN_LABEL`) and the policy text of `offerPolicyText(cancellationPolicy, freeCancellationDaysBefore, checkIn)`
  ("... gun sonuna kadar ucretsiz iptal" or "Iade edilmez"). "Musaitlik ve fiyatlari gor" stays as the small line.
- Mobile hotels tab results: the same, in correct Turkish ("2 gece, toplam ₺5.200,00", `mealPlanText`, the mobile
  offer policy helper). The header line becomes "<n> tesis listeleniyor" (the "Oda fiyatları otel detayında
  gösterilir" part goes).
- Money is formatted with the existing money helpers of each client (tr-TR). A result without `cheapestOffer` (old
  server) shows the card as today.
- Web polish found in the live walk (12:55): the dated header shows the dates as `dd.MM.yyyy` ("10.12.2026 - 12.12.2026
  tarih araliginda musait tesis", not ISO; a pure string transform, never through `Date`), and every web hotel card
  (landing and dated) shows the review score like the hotel page and the mobile cards, "4,0 / 5 (1 degerlendirme)",
  when `reviewCount > 0`.

### 21.3 Tests
- hotel-service: the cheapest of several offers is chosen (two room types, two rate plans), ties, children ages and
  rooms passed through, the undated variant has no `cheapestOffer`, availability is called once per hotel.
- web node test and mobile jest: the card price line ("2 gece, toplam ...") and the badge texts from a `cheapestOffer`.
- Live (architect): for one demo hotel and stay, `cheapestOffer.totalAmount` equals the cheapest offer of
  `/api/hotels/{id}/availability`; web and mobile result cards show it.

## 22. Provinces and tourist regions find the hotels of their towns (added 30.11 13:20, D50)
Students search "Kapadokya", "Muğla" or "Bodrum"; Enuygun, Booking and Obilet hotels accept a province or a region and
list the towns in it. Waylo matched only the exact stored city: "Muğla" found nothing although Waylo Resort Bodrum is in
Muğla, "Nevşehir" missed Kaya Taş Konak in Göreme, and "Kapadokya" was not offered at all.

### 22.1 Data (hotel-service, `util/TouristTowns`, static and factual)
Folded town name -> province (Turkish spelling), only well-known tourist towns whose province is unambiguous:
- Muğla: Bodrum, Marmaris, Fethiye, Ölüdeniz, Göcek, Dalyan, Datça, Dalaman, Köyceğiz, Ortaca, Milas.
- Antalya: Alanya, Manavgat, Side, Kaş, Kalkan, Belek, Serik, Konyaaltı, Lara, Olympos, Çıralı, Finike, Demre.
- Nevşehir: Göreme, Ürgüp, Uçhisar, Avanos, Ortahisar, Mustafapaşa.
- İzmir: Çeşme, Alaçatı, Urla, Seferihisar, Foça, Dikili, Selçuk, Şirince.
- Aydın: Kuşadası, Didim. Balıkesir: Ayvalık, Cunda. Çanakkale: Bozcaada, Gökçeada, Assos.
- Trabzon: Uzungöl. Denizli: Pamukkale. Sakarya: Sapanca. Bolu: Abant. Bartın: Amasra. Rize: Ayder. Bursa: Uludağ.
Left out on purpose because the name is also a district of another province: Kemer (Burdur), Akyaka (Kars), Edremit
(Van), and Akçay (several places).
One region alias: "Kapadokya" (also "Cappadocia") = the Nevşehir province and its towns above.

### 22.2 Matching
`PlaceNames.matches(stored, query)` keeps its meaning (exact folded match). A new area match is used for the hotel
`city` filter of `GET /api/hotels/search` (both variants) and `GET /api/hotels/discover`: a hotel matches the query when
its folded city equals the folded query, or the query is a province and the hotel's city is that province or one of
its towns, or the query is the Kapadokya alias and the hotel's city is Nevşehir or one of its towns. Never the other
way round ("Bodrum" does not match a hotel stored as "Muğla"). `country` keeps the exact match.

### 22.3 City typeahead (`GET /api/hotels/cities`)
Rows stay one per folded stored city, but a province row counts the hotels of its towns too ("Nevşehir, 2 otel" with
Göreme), and extra rows are added when public hotels exist in them: a province that has hotels only in its towns
("Muğla, 1 otel") and the region "Kapadokya" (country: the most frequent country of its hotels). Ranking, limit and
query rules are unchanged (extra rows are ranked by their own name). The response shape does not change, so web and
mobile need no change: picking "Kapadokya" sends `city=Kapadokya`.

### 22.4 Tests
- hotel-service: town -> province, region alias (both spellings, folded), no reverse match, province row counts towns,
  extra province and region rows only when they have public hotels, ranking of an extra row, unknown towns unchanged.
- Live (architect): typeahead "Kap" -> "Kapadokya", "Muğ" -> "Muğla"; dated search and discover for Kapadokya return
  the Nevşehir and Göreme hotels, Muğla returns the Bodrum hotel, Bodrum still returns only Bodrum; web and mobile pick
  "Kapadokya" from the list and get both hotels.

## 23. Travel time and next-day arrival on flight and bus results (added 30.11 14:10)
Found in the 14:00 tour: the bus card says "22:30 - 05:00" with nothing telling that 05:00 is the next morning, and no
result card shows how long the trip takes. Obilet and Enuygun show the duration ("6 sa 30 dk") and mark a next-day
arrival ("+1") on every card. Client only; the data is already in the responses.

### 23.1 Pure helpers (one per client, unit tested)
- `travelMinutes(dep, arr)`: whole minutes between departure and arrival. Flight times are instants
  (`2026-12-08T08:45:00Z`); bus times are Istanbul wall-clock times without an offset (`2026-12-08T22:30:00`): parse
  both strings the same way (append `Z` when there is no offset), so the device time zone never changes the result.
- `durationText(min)`: "45 dk", "1 sa", "1 sa 25 dk", "6 sa 30 dk" (mobile); the web writes the same ASCII text.
- `arrivalDayOffset(dep, arr)`: whole days between the Istanbul calendar dates of departure and arrival (flights:
  convert the instants to Europe/Istanbul; bus: compare the date parts as they are). 0 means same day.

### 23.2 Cards
- Web `/flights` result card: between the two times, under the line, "1 sa 25 dk · Aktarmasiz" (every offer is one
  flight number between two airports). When the arrival is on a later Istanbul day, a small "+1" next to the arrival
  time (title/aria "ertesi gun").
- Web `/bus` result card: "22:30 - 05:00 +1" with the same marker, and "6 sa 30 dk" after it.
- Mobile flights and bus tab result cards: the same in correct Turkish ("1 sa 25 dk · Aktarmasız", "+1" with the
  accessible text "ertesi gün"); the card's accessibilityLabel includes the duration and "ertesi gün varış" when +1.
- Not changed now: planner legs, the flight offer page and order screens (later, same helpers).

### 23.3 Planner legs (added 30.11 14:42)
- Web `plan/transport`: the flight leg line "11:45 - 13:10 · WD5342" and the bus leg line "22:30 - 05:00 · <company>"
  get the same "+1" marker (title and aria-label "ertesi gun") after the arrival time and " · 1 sa 25 dk" (duration)
  before the flight number / company, using `lib/travel-time.ts`.
- Mobile `plan/transport` flight leg: the line "IST 08.12 11:45 → AYT 08.12 13:10" (dates already shown) gets
  " · 1 sa 25 dk" and the accessibilityLabel the duration, using `features/travelTime.ts`. Mobile bus legs open the
  bus tab, which already shows both (23.2).

### 23.4 Flight offer screens (added 30.11 15:05)
- Web `/flights/offer`: the line "Kalkis <date time> · Varis <date time>" gets " · 1 sa 25 dk · Aktarmasiz" (dates are
  shown, so no "+1" marker is needed).
- Mobile `/flight/[id]`: under the departure/arrival rows, a line "1 sa 25 dk · Aktarmasız" (same helpers).

### 23.5 Order screens (added 30.11 15:50, D53)
The order detail lists each item by its description ("WD5342 IST-AYT, 08.12.2026 11:45, koltuk 3A", "İstanbul -
Ankara, 08.12.2026 22:30, koltuk 12"): no arrival time, no duration. Bus items already carry `pickupAt` (boarding)
and `returnAt` (arrival), both Istanbul wall-clock strings; flight items carry only `flight.departureAt`.
- package-booking-service: new migration `V16__flight_item_arrival.sql` adds `order_items.arrival_at TIMESTAMPTZ`
  (nullable). `applyFlight` stores the flight hold's `arrivalTime`, so every flight item (single flight order, each
  passenger of a multi-passenger order, cart/package items) gets it. `FlightItemDetails` gains `arrivalAt` right after
  `departureAt`. Items created before the migration keep null and show no line (no backfill: the flight data lives in
  flight-service). API-DOCS: the order item `flight: {...}` field list gets `arrivalAt`.
- Pure helper in both clients, next to the 23.1 helpers (`lib/travel-time.ts`, `features/travelTime.ts`):
  `orderTravelText(dep, arr, kind)` with kind `'flight' | 'bus'`. Arrival clock "HH:mm": a string with an offset is an
  instant shown in Istanbul time (+3 h, no DST); a string without an offset is wall-clock and keeps its own HH:mm.
  Text: `Varış <HH:mm>[ (ertesi gün)] · <duration>[ · Aktarmasız]` (the last part for flights only; "(ertesi gün)"
  when `arrivalDayOffset` > 0, the mobile helper called with `istanbul = false` for buses). Web writes ASCII:
  "Varis 05:00 (ertesi gun) · 6 sa 30 dk", "Varis 13:10 · 1 sa 25 dk · Aktarmasiz". Returns null when a time is
  missing or unparsable or the duration is not positive.
- Web `/orders` order cards: a FLIGHT item shows `<p data-testid="item-travel-time">` with the text after its "Yolcu:"
  line (from `flight.departureAt` / `flight.arrivalAt`); a BUS item shows the same element from `pickupAt` /
  `returnAt`. Mobile `/order/[id]`: a `Muted` line with the text right under the item's description line, same
  sources. Nothing is shown when the helper returns null.
- Tests: backend: a flight order item and a cart flight item store the hold's arrival and the order response carries
  `flight.arrivalAt`. Web node and mobile jest: overnight bus 22:30 -> 05:00 next day ("Varış 05:00 (ertesi gün) ·
  6 sa 30 dk"), daytime flight 08:45Z -> 10:10Z ("Varış 13:10 · 1 sa 25 dk · Aktarmasız"), flight 20:30Z -> 21:40Z
  ("Varış 00:40 (ertesi gün) · 1 sa 10 dk · Aktarmasız"), missing arrival -> null.
- Live: a new flight order's response has `flight.arrivalAt` after `departureAt`; web /orders and the mobile order
  detail show the line for that flight item and for a bus item.

## 24. Planner transport for hotels in tourist towns (added 30.11 14:25, D52)
The planner's transport step looks airports and bus terminals up by the hotel's city. A hotel stored under a town
(Kaya Taş Konak in Göreme) gets "no airport" although Nevşehir Kapadokya (NAV) serves it; the same holds for Fethiye
(DLM in Muğla), Ürgüp or Çeşme (ADB in İzmir).

### 24.1 API (hotel-service)
`GET /api/hotels/area?city={text}` (public) -> `ApiResponse<{ city, province }>`: `province` is the Turkish province
spelling when the folded city is a province (`TurkishProvinces`) or a known tourist town (`TouristTowns`, section 22),
otherwise null. Blank city -> 400 `CITY_REQUIRED`; longer than 50 characters -> 400 `INVALID_QUERY`. The literal path
wins over `/api/hotels/{id}` like `/api/hotels/cities`. API-DOCS gets one entry.

### 24.2 Planner (web `plan/transport`, mobile `plan/transport`)
- Flight leg: when `airportsForCity(list, hotelCity)` is empty, ask `/api/hotels/area?city=<hotel city>`; when its
  province differs from the hotel city, search airports for the province and use `airportsForCity(list, province)`.
  When that finds airports, a small note under the destination: web "Goreme icin Nevsehir havalimanlari gosteriliyor.",
  mobile "Göreme için Nevşehir havalimanları gösteriliyor." Everything after that (legs, fares, cart) is unchanged.
- Bus leg: the same fallback with `busCityFor(terminals, province)` and the note "... Nevşehir otogarları ...". 
- Area lookup failures are silent (the step behaves as today).
- Tests: web node test and mobile jest for the pure fallback decision (city hit, province hit, nothing, same name).
- Live (architect): plan a stay at Kaya Taş Konak (Göreme) on web and mobile; the flight leg offers NAV with the note.

### 24.3 Nearest airports across provinces (spec 30.11; delivered 07.12, web note with Turkish letters)
The province fallback leaves towns without a flight leg when their province has no airport in flight-service (V4 has
none for Aydın, Bartın, Sakarya, Bolu), and it offers a farther airport where the usual one is in a neighbouring
province. Hotels in these towns get an explicit list of the airports travellers actually use, checked against V4.
- hotel-service `TouristTowns`: an optional ordered list of IATA codes per town (first = usual choice): Kuşadası
  ADB, BJV; Didim BJV, ADB; Kaş DLM, AYT; Kalkan DLM, AYT; Göreme, Ürgüp, Uçhisar, Avanos, Ortahisar, Mustafapaşa
  NAV, ASR; Amasra ONQ; Sapanca SAW, KCO. Abant gets none (no airport is a sensible choice, the bus leg covers it).
  Towns whose own name or province already finds the right airport (Bodrum BJV, Alanya GZP, Fethiye DLM, Çeşme ADB,
  Pamukkale DNZ, Uzungöl TZX, Ayder RZV, Ayvalık EDO/BZI, Uludağ YEI) get no list.
- `GET /api/hotels/area` adds `airports: string[]` (empty when none). API-DOCS entry updated.
- Planner, web and mobile: decision order for the flight leg is (1) airports of the hotel city, (2) `area.airports`,
  looked up one by one with the existing `/api/airports/search?q=<code>` call and kept in the given order, with the
  note "Kuşadası için en yakın havalimanları gösteriliyor." (web ASCII: "Kusadasi icin en yakin havalimanlari
  gosteriliyor."), (3) the province fallback of 24.2. Bus legs are unchanged.
- Tests: a hotel-service unit test pins every listed code to a copy of the V4 code list (a typo cannot pass) and
  checks the order; controller test for Kuşadası (ADB, BJV), Bodrum ([]), unknown ([]); web node and mobile jest for
  the decision order (city hit, nearest list, province, nothing).
- Live (architect): `/api/hotels/area?city=Kuşadası`; planner transport step for an injected Kuşadası stay on web
  and mobile shows ADB first with the note.


## 25. Sort and filter flight and bus results (added 07.12 11:45, D58)

With the realistic networks of D57 a route has up to seven flights a day from three airlines and several bus departures
from three companies, so the result lists need what Obilet and Enuygun offer above every list. Client side only: the
results of the selected day are already loaded; no backend change.

- Where: web /flights (one-way list and both round-trip legs), web /bus, mobile flights tab (both legs) and bus tab. One
  bar above the list (round trip: one bar that applies to both legs).
- Sort (one choice, default "En ucuz"): "En ucuz" (price ascending; group price when adults > 1, ties by departure),
  "En erken kalkış", "En geç kalkış", "En kısa süre" (travel time of section 23; ties by price).
- Filters (all optional, combinable, the selection survives changing the day on the fare strip):
  - Company: one checkbox per airline or bus company present in the day's results, with the count, for example
    "Mavi Ufuk Hava Yolları (3)". No company selected = all.
  - Departure time: four chips with Istanbul local times: "Sabah 06:00-11:59", "Öğle 12:00-17:59", "Akşam 18:00-23:59",
    "Gece 00:00-05:59". No chip = all.
  - Flights only: cabin "Ekonomi" / "Business" when both exist in the day's results.
- The summary line under the bar: "7 uçuştan 3 tanesi gösteriliyor" / "5 seferden 2 tanesi gösteriliyor"; when filters
  hide everything: "Bu filtrelerle sonuç yok." with a "Filtreleri temizle" button. The fare strip and price alerts are not
  filtered (they show the day's lowest price over all offers).
- Web keeps sort and filters in the URL (`sort=price|early|late|short`, `airline=` or `company=` repeated, `slot=morning|
  noon|evening|night` repeated, `cabin=`) so the back link from an offer page restores them; old links mean defaults.
  Mobile keeps them in the screen state.
- Pure helpers with tests (web node, mobile jest): sorting with ties, slot of a departure in Istanbul time (00:00 and
  23:59 edges, a departure stored in UTC), company counts, the summary texts, URL round trip on web.
- Accessibility: the bar is a labelled group; chips are toggle buttons with aria-pressed; counts are part of the label.

## 26. Compare every rental company in a city (added 07.12 12:20, D59)

Enuygun and Obilet ask for a place and dates only; the result lists every company's cars at that place with the company
and the branch on each card, then sort and filters. Waylo asked for one branch first, so a customer saw one company's
one to six cars and had to guess which branch to try. With the D57 network (three companies, 18 branches, every hotel
city) a city has up to four branches and more than fifteen offers.

Backend (car-rental-service, public like `/api/car-offers`; gateway route and the JWT public path list get the new path):
- `GET /api/car-offers/city?city=&pickupAt=&returnAt=&driverAge=` returns the offers of every sellable branch of the
  city: the same branch set as `GET /api/car-branches?city=` (folded city, active branch, sellable organization), pickup
  and return at the same branch, each branch computed with exactly the rules of `GET /api/car-offers` (branch hours,
  driver age, free sellable unit, rate). A branch that rejects the request (closed at that hour, period invalid for it)
  is skipped, not an error; a request that is invalid for every branch (return before pickup, pickup in the past) gets
  the same error as the branch endpoint (today 422 `INVALID_TIME` and friends). A city without sellable branches returns `[]`.
- Item `CityOfferResponse` = every `OfferResponse` field plus `branchName`, `branchAddress` and `companyName` (the
  organization name from auth; on a failed lookup the branch name, so the list never breaks). Sorted by `totalAmount`,
  ties by company name, then branch name (Turkish collation not required, folded compare is enough).
- Guard: at most 20 branches per call (warning in the log when cut). Branch lookups of the organization status reuse
  the per-request cache the branch list already uses.
- JUnit: two organizations in one city, a branch closed at pickup time skipped, an unsellable organization skipped,
  "istanbul" finds "İstanbul", company name fallback, sort ties.

Web `/vehicles`:
- The pickup branch select gets the first option "Tüm şubeler", selected by default once a city is chosen. In this
  mode the return branch select is hidden, the note "Aracı aldığın şubeye teslim edersin." is shown and the search calls
  the city endpoint. Choosing a branch keeps today's flow (one-way return, unavailable reasons of UX-FIXES 8).
- City mode cards show the company and the branch above today's card content: "Pusula Araç Kiralama · İstanbul
  Havalimanı (IST)". "Kirala" orders with that offer's own `pickupBranchId` and `returnBranchId`.
- A sort and filter bar in the style of section 25 (same component look, labelled group, aria-pressed chips, counts in
  the labels): sort "En ucuz" (default, total price, ties by company) and "En düşük depozito"; filters "Firma" (with
  counts, hidden when one company), "Vites" (Otomatik, Manuel), "Yakıt" (Benzin, Dizel, LPG, Hibrit, Elektrik, only the
  ones present), "Sınıf" (the existing CATEGORY_LABEL texts, only the ones present). Summary "16 araçtan 5 tanesi
  gösteriliyor"; "Bu filtrelerle sonuç yok." with "Filtreleri temizle". URL keeps `sort=price|deposit`, `company=`,
  `transmission=`, `fuel=` and `category=` (repeated); old links mean defaults; a new search starts with defaults.
- City mode without offers: "Bu tarihlerde {şehir} için müsait araç yok. Bir şube seçersen nedenlerini görürsün."
- The driver age label "Şoför yaşi" becomes "Sürücü yaşı" (as on mobile).

Mobile cars tab: the same city mode ("Tüm şubeler" first and default), the company and branch line on cards, the
section 25 bar reused with the car sort and filters above, state in the screen, a new search resets it.

Not in this section: the planner car step (it already offers branches near the hotel), one-way returns in city mode.
Tests: web node tests for the car filter helpers (labels, counts, sort ties, URL round trip), mobile jest for the same
helpers, backend JUnit above. Live: a probe compares the city endpoint with the union of the per-branch endpoint for
every branch of a city.

### 26.1 The planner car step compares every company too (added 07.12 12:40)

The guided planner (TRIP-PLANNER-CONTRACT, web `/plan/car`, mobile `plan/car`) searched the first branch of the hotel
city on its own and showed one company's cars. It now opens in the city mode of section 26 for the hotel city:
- The automatic first search calls `GET /api/car-offers/city` with the stay's car times (`carTimes`) and the default
  driver age; the branch choice gets "Tüm şubeler" first and selected, the city's branches after it (a branch still
  gives today's branch search, its one-way option and the unavailable cards).
- Cards show the "Firma · Şube" line; the section 26 sort and filter bar sits above them (same component as the
  classic search); "Sepete ekle" builds the cart item with the offer's own `pickupBranchId` and `returnBranchId` and
  keeps the label the cart and `carInCart` already use (the stay dates stay the key, so "Bu konaklama için araç
  sepette" keeps working).
- "Araç istemiyorum" / "Hayır, sepete git" and every other planner step are unchanged; the planner e2e specs keep
  passing.

## 27. Bus results name the terminals and the route (added 07.12 12:50, D60)

Obilet and Enuygun show the boarding and the arrival terminal on every bus result ("Esenler Otogarı → AŞTİ Otogarı")
and a "Güzergah" with every stop and its time. Waylo showed only the cities, so a traveller in İstanbul (Esenler and
Alibeyköy) could not tell where to board, and a passenger boarding at a middle stop did not see where the bus comes from.

Backend (bus-service, `GET /api/bus-trips`, no new endpoint):
- `TripOffer` gains `fromTerminalName`, `toTerminalName` and `stops`: every stop of the trip in order,
  `{seq, city, terminalName, arrivalAt, departureAt}` in the same local time format as `departureAt` (arrivalAt null
  at the first stop, departureAt null at the last). The passenger's part stays `fromSeq..toSeq`.
- The search already loads the stops and terminals of all candidate trips in one batch; use those maps, no query per
  trip. The calendar (`/calendar`) and the seat map are unchanged.
- JUnit: names and order for a trip with three stops, a search from the middle stop keeps the full list and the right
  fromSeq/toSeq, first and last stop nulls.

Web `/bus` and mobile bus tab:
- Under the times on every card: "Esenler Otogarı → AŞTİ Otogarı".
- A "Güzergah" toggle (button with aria-expanded) when the trip has more than two stops: the stops with time, city and
  terminal; the passenger's stops are marked "Biniş" and "İniş", stops outside the passenger's part are muted.
- Fare strip, price alerts and the section 25 bar are unchanged. Pure helper for the stop list (times, marks, muted,
  when to show the toggle) with node / jest tests; correct Turkish letters; the toggle is keyboard and screen reader
  usable.

### 27.1 Bus order items name the boarding terminal (added 07.12 12:55)

The order item text the customer reads on /orders, the mobile order screen, the voucher and the e-mails was
"İstanbul - Ankara, 02.12.2026 22:30, koltuk 1". New bus items add the boarding terminal after the time:
"İstanbul - Ankara, 02.12.2026 22:30, biniş Esenler Otogarı, koltuk 1" (package-booking-service `busDescription`,
from the hold's `fromTerminalName`; omitted when the hold has no name). Existing items keep their text; the
"İstanbul - Ankara" start stays, so searches and checks on it keep working. Unit test for both cases; the live
test-bus check extends to "biniş {terminal}".

## 28. Sort and filter hotel results (added 07.12 13:50, D61)

Booking, Enuygun and Obilet put sort and filters above every hotel list. After sections 25 and 26 every other result
list of Waylo has a bar; the web hotel list had only a name box and star chips and the mobile hotel list nothing.
Client side, the results are already loaded, no backend change.

- Where: web `/hotels` (the landing list and the dated results) and the mobile hotels tab (dated results).
- Sort, one choice: "En ucuz" (dated results: the stay total of `cheapestOffer`; the landing list: its "from" price;
  hotels without a price last), "En yüksek puan" (`averageScore` descending, then `reviewCount` descending, hotels
  without reviews last), "Yıldız" (`starRating` descending, then price). Default "En ucuz".
- Filters, combinable: star chips 3, 4, 5 with counts (they replace the web's star chips), "Puanı 4 ve üzeri"
  (`averageScore` ≥ 4 of 5), and on dated results "Ücretsiz iptal" (`cheapestOffer.cancellationPolicy` is
  FREE_CANCELLATION) and "Kahvaltı dahil" (`cheapestOffer.mealPlan` is BREAKFAST, HALF_BOARD, FULL_BOARD or
  ALL_INCLUSIVE). A filter chip is shown only when at least one hotel of the list matches it.
- Summary "9 otelden 3 tanesi gösteriliyor"; "Bu filtrelerle sonuç yok." with "Filtreleri temizle" (keeps the sort).
- Web keeps sort and filters in the URL (`sort=price|rating|stars`, `stars=` repeated, `score=4`, `free=1`,
  `breakfast=1`) next to the search of section 14; old links mean defaults; the name box stays as it is.
- Mobile: the same row "Sırala" + "Filtrele" and chip look as section 25 (aria-expanded on the buttons), state in
  the screen, a new search resets it.
- Pure helpers (sort ties, counts, filters, summary, URL round trip on web) with node / jest tests; the bar is a
  labelled group "Otelleri sırala ve filtrele" with aria-pressed chips.

## 29. A realistic hotel network for the demo (added 07.12 15:50, D62)

Dated hotel search 14 days ahead lists one hotel in Antalya, Bodrum, İzmir, Nevşehir, Ankara and Trabzon and two in
İstanbul: the demo sells 8 hotels of one organisation ("Waylo Demo Hotels"), next to about 6,000 flights and 91 cars
(D57). The bar of section 28 has almost nothing to sort ("1 otelden 1 tanesi gösteriliyor") and the planner's hotel
step offers one choice. Booking, Enuygun and Obilet show dozens of hotels per city with different stars, boards and
cancellation terms.

### 29.1 Script
`scripts/seed-hotel-network.py`, built the D57 way:
- Only the public partner and admin APIs: organisation application with vergi levhası, hotel documents and the
  Turizm İşletmesi Belgesi of D55 uploaded and approved, hotel content, room types, rate plans, inventory and rate
  rules, photos, a publication request approved by the admin (reuse `hotel_documents.py` and the helpers of
  `seed-demo.py`: `approve_documents`, `publish`, `upload_file`). Never SQL.
- Idempotent: organisations and hotels are found by name, a second run prints only skips and changes nothing.
  Works on an empty database and on the current one; never touches hotels it did not create.
- Credentials from the environment or .env (one partner account per company, `seed-otel-<tag>@waylo.test`, password
  generated into .env like the other seeds), never printed. A `--dry-run` prints the plan.

### 29.2 Companies and hotels
- Five invented hotel companies with correct Turkish letters: two small chains whose hotels share a brand in the
  name, three companies of independent hotels with their own names. No real hotel brand, Turkish or international
  (for example Rixos, Dedeman, Divan, Barut, Limak, Titanic, Kaya, Voyage, Rubi, Gloria, Maxx Royal, Elite World,
  Kervansaray, Hilton, Marriott, Radisson, Wyndham, Accor brands); check every name with a web search before use.
- About 45 hotels, `city` = the town as customers type it (section 22 maps towns to provinces), real neighbourhoods and
  streets, coordinates inside the town:
  İstanbul 8 (Sultanahmet, Galata/Beyoğlu, Kadıköy, Beşiktaş, Şişli, airport area), Antalya 8 (Kaleiçi, Lara,
  Konyaaltı, Belek, Alanya), Bodrum 5 (Gümbet, Bitez, Yalıkavak, Türkbükü, center), Fethiye/Ölüdeniz, Marmaris,
  Dalyan 5, İzmir 5 (Alsancak, Konak, Çeşme, Alaçatı), Kapadokya 5 (Göreme, Uçhisar, Ürgüp), Ankara 4, Trabzon and
  Uzungöl 3, Kuşadası 2.
- Stars 2 to 5, most hotels 3 and 4 stars; a Turkish description of one or two sentences that fits the place; a
  Turizm İşletmesi Belgesi number in the D55 format, valid at least one more year.

### 29.3 Rooms, boards, prices, inventory
- 2 to 4 room types per hotel (Standart oda, Deniz / Boğaz / vadi manzaralı oda, Aile odası, Suit) with sensible
  occupancy limits.
- 1 to 3 rate plans per hotel with a board that fits it (ROOM_ONLY for city hotels, BREAKFAST, HALF_BOARD,
  ALL_INCLUSIVE for coastal resorts); where a hotel has two plans, a non-refundable one about 10-15 % cheaper next to
  free cancellation 1 to 7 days before arrival.
- Price for 2 adults per night in 2026 TRY by region and stars, for example İstanbul 3★ 2,400-3,800, 4★ 3,800-6,500,
  5★ 7,500-18,000; Kapadokya cave hotels 4★ 3,500-6,500; Antalya, Bodrum and Muğla towns in July-August about 1.8
  times their winter price; weekends 10-15 % higher.
- Inventory and rates for at least 120 days, allotment 2 to 10 per room type; a few hotels are sold out on a few
  dates so the "dolu" states of the product appear naturally.

### 29.4 Photos
- 3 to 5 photos per hotel from Wikimedia Commons through `scripts/demo-media/fetch_hotel_photos.py` and its
  `curated.json` (CC0 / Public Domain first, CC BY and CC BY-SA only with the attribution in CREDITS.md and on the
  page, as today). About 120 new curated photos.
- A cover is never used twice; a non-cover photo is shared by at most two hotels; photos fit the place (sea and pool
  for the coast, cave rooms for Kapadokya, city rooms for İstanbul and Ankara). No AI-generated pictures.

### 29.5 Out of scope
Reviews: only real stays write reviews. The score chip of section 28 stays hidden while no hotel of a list has
reviews; a demo review source needs its own decision.

### 29.6 Done when (live checks by the coordinator)
- Dated search 14 days ahead returns at least 6 hotels for İstanbul and Antalya and at least 3 for every other place
  above, with at least two star classes and both cancellation kinds in each of the two big cities; "Muğla" and
  "Kapadokya" find the hotels of their towns (section 22).
- `live_data_quality` (public names and texts in correct Turkish, no real brands) and the hotel filter walk pass; the
  publication, documents, certificate and public projection checks stay green; a second run of the script changes
  nothing.
