# Waylo API Documentation

> Microservices-based flight + hotel + car rental package booking platform.
>
> **Base URL (via Gateway):** `http://localhost:8080`
>
> **Stack:** Java 21, Spring Boot 4.0.8, Spring Cloud 2025.1.3, PostgreSQL 16, Kafka, Redis, Eureka

---

## Table of Contents

1. [Common Patterns](#common-patterns)
2. [Flight Service](#1-flight-service)
3. [Flight Seat Inventory Service](#2-flight-seat-inventory-service)
4. [Hotel Service](#3-hotel-service)
5. [Car Rental Service](#4-car-rental-service)
6. [Package Booking Service](#5-package-booking-service)
7. [Pricing Service](#6-pricing-service)
8. [Payment Service](#7-payment-service)
9. [CRM Service](#8-crm-service)
10. [Check-in Service](#9-check-in-service)
11. [Notification Service](#10-notification-service)
12. [Saga Orchestrator (retired)](#11-saga-orchestrator)
13. [Traffic Simulator](#12-traffic-simulator)
14. [Auth Service and Account](#13-auth-service-and-account)
15. [Bus Service](#14-bus-service)
16. [Service-to-service (internal) endpoints](#15-service-to-service-internal-endpoints)
17. [Added 2026-11-24: hotel publication, stay check-out, payouts, Kafka DLT, hotel photos, order expiry/reconciliation, notification retries](#16-added-2026-11-24)
18. [Enums Reference](#enums-reference)
19. [Kafka Events](#kafka-events)
20. [Architecture](#architecture)

---

## Common Patterns

### Success Response

```json
{
  "success": true,
  "data": { ... },
  "message": "Optional message",
  "timestamp": "2026-10-11T12:00:00Z"
}
```

### Error Response

```json
{
  "status": 404,
  "error": "Not Found",
  "message": "Hotel not found with id: ...",
  "path": "/api/hotels/...",
  "timestamp": "2026-10-11T12:00:00Z"
}
```

### Validation Error (400)

```json
{
  "status": 400,
  "error": "Bad Request",
  "message": "Validation failed",
  "path": "/api/flights",
  "timestamp": "2026-10-11T12:00:00Z"
}
```

### ID Format

All entity IDs are UUID v4: `"550e8400-e29b-41d4-a716-446655440000"`

### Timestamps

ISO 8601 UTC format: `"2026-10-11T12:00:00Z"`

---

## 1. Flight Service

**Port:** 8081 | **DB:** flight_db

### Airports

#### `POST /api/airports` - Create Airport

```json
// Request
{
  "iataCode": "IST",           // required, exactly 3 chars
  "name": "Istanbul Airport",   // required
  "city": "Istanbul",           // required
  "country": "Turkey",          // required
  "timezone": "Europe/Istanbul",// required
  "latitude": 41.275278,        // optional
  "longitude": 28.751944        // optional
}

// Response: 201 Created
{
  "success": true,
  "data": {
    "id": "uuid",
    "iataCode": "IST",
    "name": "Istanbul Airport",
    "city": "Istanbul",
    "country": "Turkey",
    "timezone": "Europe/Istanbul",
    "latitude": 41.275278,
    "longitude": 28.751944,
    "createdAt": "2026-10-11T12:00:00Z",
    "updatedAt": "2026-10-11T12:00:00Z"
  },
  "message": "Airport created"
}
```

#### `GET /api/airports/{id}` - Get Airport by ID
#### `GET /api/airports/search?q=&limit=` - Airport typeahead (public)
Matches IATA code, city and name ignoring case and Turkish letters (`esenboga`, `Izmir`, `ist`). Rank: 0 exact (an exact IATA code ranks first), 1 prefix, 2 word prefix, 3 contains (3+ chars); ties alphabetical. `q` is required, 1..50 chars after trim, else `400 INVALID_QUERY`. `limit` default 10, clamped to 1..20. Response `ApiResponse<List<AirportResponse>>`. Reference data: every Turkish civil airport with scheduled service (migration `V4__turkish_airports.sql`, country `Türkiye`).

#### `GET /api/airports/iata/{iataCode}` - Get Airport by IATA Code
#### `GET /api/airports` - List All Airports
#### `PUT /api/airports/{id}` - Update Airport
#### `DELETE /api/airports/{id}` - Delete Airport (204 No Content)

### Flights

#### `POST /api/flights` - Create Flight

```json
// Request
{
  "flightNumber": "TK1001",           // required, max 10 chars
  "departureAirportCode": "IST",      // required, IATA code
  "arrivalAirportCode": "SAW",        // required, IATA code
  "departureTime": "2026-12-01T10:00:00Z", // required
  "arrivalTime": "2026-12-01T12:30:00Z",   // required
  "airline": "Turkish Airlines",       // required
  "status": "SCHEDULED"               // optional, default SCHEDULED
}

// Response: 201 Created
{
  "success": true,
  "data": {
    "id": "uuid",
    "flightNumber": "TK1001",
    "departureAirportCode": "IST",
    "departureAirportName": "Istanbul Airport",
    "arrivalAirportCode": "SAW",
    "arrivalAirportName": "Sabiha Gokcen Airport",
    "departureTime": "2026-12-01T10:00:00Z",
    "arrivalTime": "2026-12-01T12:30:00Z",
    "airline": "Turkish Airlines",
    "status": "SCHEDULED",
    "createdAt": "...",
    "updatedAt": "..."
  }
}
```

#### `GET /api/flights/{id}` - Get Flight by ID
#### `GET /api/flights/number/{flightNumber}` - Get Flight by Number
#### `GET /api/flights` - List Flights (paged)

Bounded list, sorted by departure time ascending (2026-11-27). The body stays `ApiResponse<List<FlightResponse>>`;
the number of matching rows is in the `X-Total-Count` response header (exposed to browsers by the gateway CORS config).

| Param | Type | Default | Description |
|-------|------|---------|-------------|
| `page` | int | 0 | Page number (negative values become 0) |
| `size` | int | 50 | Page size, clamped to 1..200 |
| `from` / `to` | ISO date | - | Departure day range, inclusive, Europe/Istanbul days |
| `status` | `SCHEDULED` \| `CANCELLED` | all | Status filter |
| `upcoming` | boolean | false | Only departures from now on |
| `flightNumber` | string | - | Contains filter, case-insensitive; only letters and digits are used |

#### `GET /api/flights/search` - Search Flights

| Param | Type | Required | Description |
|-------|------|----------|-------------|
| `from` | String | Yes | Departure airport IATA code |
| `to` | String | Yes | Arrival airport IATA code |
| `departureFrom` | Instant | Yes | Start of departure window |
| `departureTo` | Instant | Yes | End of departure window |

#### `PUT /api/flights/{id}` - Update Flight
#### `DELETE /api/flights/{id}` - Delete Flight (204)
#### `POST /api/flights/{id}/cancel` - Cancel Flight

---

## 2. Flight Seat Inventory Service

**Port:** 8082 | **DB:** flight_seat_inventory_db

#### `POST /api/seat-inventory/seats` - Create Seat

```json
// Request
{
  "flightNumber": "TK1001",  // required
  "seatNumber": "12A",       // required, max 5 chars
  "seatType": "ECONOMY",     // required
  "price": 1500.00           // required
}

// Response: 201 Created
{
  "success": true,
  "data": {
    "id": "uuid",
    "flightNumber": "TK1001",
    "seatNumber": "12A",
    "seatType": "ECONOMY",
    "price": 1500.00,
    "available": true,
    "reservationId": null,
    "createdAt": "...",
    "updatedAt": "..."
  }
}
```

#### `GET /api/seat-inventory/seats/{flightNumber}` - List All Seats for Flight
#### `GET /api/seat-inventory/seats/{flightNumber}/available` - List Available Seats
#### `GET /api/seat-inventory/seats/{flightNumber}/{seatNumber}` - Get Specific Seat
#### `GET /api/seat-inventory/seats/{flightNumber}/count` - Available Seat Count

#### `POST /api/seat-inventory/seats/{flightNumber}/reserve` - Reserve Seat

```json
// Request
{ "seatNumber": "12A" }

// Response
{
  "success": true,
  "data": {
    "flightNumber": "TK1001",
    "seatNumber": "12A",
    "reservationId": "generated-uuid",
    "price": 1500.00,
    "reservedAt": "2026-10-11T12:00:00Z"
  },
  "message": "Seat reserved"
}
```

#### `DELETE /api/seat-inventory/seats/{flightNumber}/reserve` - Cancel Reservation

```json
// Request
{ "seatNumber": "12A" }
// Response: 204 No Content
```

### Added endpoints (flight seat inventory, flight offers)

Gateway route: `/api/seat-inventory/**`, `/api/flight-offers`, `/api/flight-offers/**`. `SeatAccessFilter`: reads are open, reserve/cancel need a user, every other write needs ADMIN.

#### `GET /api/fx-rates` - Display exchange rates (public, DECISIONS-3112-CONTRACT 9.2)

The stored TCMB ForexSelling rates for EUR, USD and GBP, for the "yaklaşık € 65" display only; payments stay in TRY.
A rate older than 4 calendar days (Istanbul) or missing is left out. Answer: `{ success, data: { rates: [{ currency, tryPerUnit, date }], maxAgeDays: 4 } }`.

#### `POST /api/seat-inventory/seats/bulk` - Create seats in bulk (ADMIN)

| Field | Type | Validation |
|-------|------|-----------|
| `flightNumber` | String | required |
| `seatType` | String | required |
| `price` | BigDecimal | required, >= 0.01, max 8 integer and 2 fraction digits |
| `fromRow` | Integer | required, 1..999 |
| `toRow` | Integer | required, 1..999 |
| `letters` | String | required, distinct characters between A and K |

Response `data`: `{flightNumber, created}`. Errors: 400 validation, 403 not ADMIN, 409 on existing seats.

#### `DELETE /api/seat-inventory/seats/{flightNumber}/{seatNumber}` - Delete seat (ADMIN)

204 No Content. 403 for non-ADMIN, 404 if the seat does not exist, 409 `SEAT_HELD` if the seat has an active hold.

#### `GET /api/flight-offers?from=&to=&date=&adults=` - Search flight offers (public)

`from`, `to` (airport codes) and `date` (ISO date) are required, `adults` defaults to 1 (1..9, otherwise 422
`PASSENGER_COUNT_UNSUPPORTED` "adults must be between 1 and 9"). Response `data`: list of
`{offerId, supplier, flightNumber, airline, departureAirport, arrivalAirport, departureTime, arrivalTime, cabin, currency,
totalAmount, availableSeats, expiresAt, adults, groupTotal}`. Offers are short-lived; use `offerId` in `POST /api/orders/flight`.
A cabin is offered only with at least `adults` free seats; `totalAmount` is the per-passenger price (the `adults`-th
cheapest free seat of the cabin), `groupTotal` = `totalAmount` x `adults`, `availableSeats` the cabin's free seats.
`from`/`to` are trimmed and upper-cased: 400 `INVALID_AIRPORT` unless both are 3 letters, 400 `SAME_AIRPORT` if equal,
400 `INVALID_FLIGHT_SEARCH` for any other flight-service 4xx. A well-formed but unknown airport gives 200 with `[]`.
503 `SERVICE_UNAVAILABLE` only when flight-service is down or times out.

#### `GET /api/flight-offers/calendar?from=&to=&start=&days=&adults=` - Low-fare date strip (public)

`from`, `to`: IATA codes (trimmed, upper-cased; 400 `INVALID_AIRPORT` unless 3 letters, 400 `SAME_AIRPORT` if equal). `start` required ISO date,
`days` 1..31 (default 7); `start` before today (Europe/Istanbul) or a bad `days` gives 400 `INVALID_DATE_RANGE`.
`adults` defaults to 1 (1..9, otherwise 422 `PASSENGER_COUNT_UNSUPPORTED`, same as the offer search; prices and `flights` follow the same `adults` rule). Response `data`:
one entry per day of `[start, start + days)` in date order, `{date, minPrice, currency, flights}`; `minPrice` is the
lowest `totalAmount` that `GET /api/flight-offers` returns for that date, `flights` the number of sellable flights with a
free seat; a day without offers has `minPrice: null, currency: null, flights: 0`. Days are taken in the departure
airport's time zone (same as the flight-service date search); an unknown departure or arrival airport gives only empty days.
503 `SERVICE_UNAVAILABLE` only when flight-service fails (outage or timeout); other flight-service 4xx: 400 `INVALID_FLIGHT_SEARCH`.

#### `GET /api/flight-offers/{offerId}?adults=` - Re-price an offer (public)

`adults` optional, default 1 (1..9, otherwise 422 `PASSENGER_COUNT_UNSUPPORTED`). 409 `NO_SEAT_AVAILABLE` when the cabin has
fewer than `adults` free seats, 409 `FARE_CHANGED` when the per-passenger price differs from the signed one.
Response `data`: one offer (same fields). Errors: 404 for an unknown offer; the exact failure for an expired offer was not verified in source.

#### `GET /api/flight-offers/{offerId}/seat-map` - Duffel seat map (public, SEAT-MAP-CONTRACT.md 6.2)

Only DUFFEL offers (`DFL.` ids); INTERNAL offers: 404 `SEAT_MAP_NOT_AVAILABLE`. Cached per Duffel offer for at most 60 s.
Response `data`: `{offerId, currency: "TRY", segments[] {segmentIndex, flightNumber, departureAirport, arrivalAirport, cabins[]
{cabinClass, deck, aisles, wingFirstRow, wingLastRow, rows[] {number, exitRow, sections[][] cell}}}}`. Cell: `{type}` for
EMPTY, BASSINET, LAVATORY, GALLEY, CLOSET, STAIRS; SEAT adds `designator, available, price (TRY, null when not available,
0.00 free), name, disclosures[]`; `available`/`price` are the first passenger's, `passengers[] {passengerIndex, price}`
(PERSONA-FIXES-CONTRACT 7.4) lists every passenger (offer order) the seat is sold to at that passenger's TRY price. An exit
row seat for a child, an adult under 18 or an adult with a lap infant: hold 422 `SEAT_EXIT_ROW`. No seat map from the airline: 200 with `segments: []`.
Hold with seats: `POST /internal/flight-holds` takes optional `seats: [{segmentIndex, designator}]` (DUFFEL only, at most one
per segment; INTERNAL 422 `SEATS_NOT_SUPPORTED`; taken seat 409 `SEAT_UNAVAILABLE`). The hold adds `seats[] {segmentIndex,
flightNumber, designator, price, refused}`, `seatsAmount`, `seatsRefused`, `seatsRefundAmount`; `seatNumber` = "12A · 14C".

#### D112: Duffel passengers, cabin class and extra bags (DUFFEL-PASSENGERS-BAGS-CONTRACT.md 1-3)

Search: `GET /api/flight-offers` and `/calendar` take `cabin=ECONOMY|PREMIUM_ECONOMY|BUSINESS|FIRST` (any case; other
values 422 `INVALID_CABIN`). Duffel is asked for `adults` x `{type: adult}` and `cabin_class` = the cabin in lower case
(ECONOMY when `cabin` is missing); the 2-minute search cache is keyed by route, date, adults and cabin. INTERNAL offers are
filtered to the given cabin (ECONOMY or BUSINESS seats; PREMIUM_ECONOMY and FIRST give none); without `cabin` INTERNAL
keeps every cabin as before. A DUFFEL offer for N adults (1..9, no more 422 for N > 1): `adults` = N, `groupTotal` =
Duffel `total_amount` in TRY (everyone), `totalAmount` = `groupTotal / N` half up (display only), `cabin` = the offer's
cabin. `GET /api/flight-offers/{offerId}?adults=N` for a DUFFEL offer of another passenger count: 422
`PASSENGER_COUNT_MISMATCH`; FARE_CHANGED compares `groupTotal`.

`GET /api/flight-offers/{offerId}/extras` (public, DUFFEL only; INTERNAL 404 `EXTRAS_NOT_AVAILABLE`): from Duffel
`GET /air/offers/{id}?return_available_services=true`, baggage services only. Response `data`: `{currency: "TRY", bags[]
{id, passengerIndex, segmentIndexes[], kind: CHECKED|CARRY_ON, maxWeightKg, maxQuantity, price}}`; `price` per piece,
converted like the fare (same rate, buffer and rounding). No bag services: `bags: []`.

Booking: `POST /api/orders/flight` takes `passengers[]` {firstName, lastName, title MR|MRS|MS, gender MALE|FEMALE,
birthDate, nationality, email, phone, passportNumber, passportCountry, passportExpiry} (one per adult, in order; e-mail
and phone on the first only, Duffel gets the lead's for everyone; the flat passenger* fields stay the lead's) and
`bags[] {id, quantity}`. `POST /api/orders/package`: a DUFFEL FLIGHT item sends the adults in `flightPassengers` with the
same fields (identity optional; `Item.passengers` stays the BUS list) and `bags`; one adult may keep the flat passenger*
fields. `seats[]` gains `passengerIndex` (default 0): at most one seat per passenger and segment, no seat twice; the seat
map service of that passenger's Duffel id is booked. INTERNAL items with bags: 422 `EXTRAS_NOT_AVAILABLE`.
Hold (`POST /internal/flight-holds`): `passengers[]`, `bags[]`; a DUFFEL offer for N > 1 adults needs exactly N
passengers (422 `PASSENGER_COUNT_MISMATCH`, also for the flat single-passenger fields; a passenger with missing data:
422 `PASSENGER_DATA_REQUIRED`). Unknown bag id or quantity above the maximum: 409
`BAG_UNAVAILABLE` "Seçtiğiniz bagaj artık sunulmuyor. Lütfen yeniden seçin.". Bags add to the hold total like seats; with
seats or bags the hold stays local and the instant order at ticketing carries every passenger and every service
(`services[{id, quantity}]`, payment = offer total + services). The hold answer adds `passengers[] {index, firstName,
lastName, ticketNumber}`, `bags[] {id, passengerIndex, segmentIndexes, kind, maxWeightKg, quantity, price, amount,
refused}`, `bagsAmount`, `adults`, `servicesRefundAmount` (= `seatsRefundAmount`, every refused seat and bag);
`ticketNumber` lists one e-ticket per passenger in passenger order; `cabin` is the offer's cabin. Duffel refuses a
service: one retry without services, the refused services' share goes back through settle-ticketed (the ticket mail:
"Seçtiğiniz ek hizmetler (koltuk veya bagaj) havayolu tarafından onaylanmadı. Ücreti (₺X) kartınıza iade edildi.").
Order: one FLIGHT item for all adults, amount = Duffel total + services, service fee = flight fee x adults;
`seat_number` holds every seat (V26: 200 characters). flight-seat-inventory V11: `supplier_holds.passengers_json`,
`cabin`.

#### D115: children and infants on flights (FLIGHT-CHILDREN-CONTRACT.md 1-4)

Search: `GET /api/flight-offers`, `/calendar` and `GET /api/flight-offers/{offerId}` take `childAges=8,4` (0-8 values,
each 2..17, D119) and `infantAges=1` (each 0..1, at most one infant per adult); adults + children at most 9. Ages are on the
travel date. Out of range: 422 `INVALID_PASSENGERS` "Yolcu sayısı veya yaşları geçersiz." (the adults range itself
stays 422 `PASSENGER_COUNT_UNSUPPORTED`). The search cache key includes the ages. Duffel is asked for N x
`{type: adult}`, then one `{age: a}` per child and per infant in that order (never type and age together; an infant
comes back as `infant_without_seat`). Every offer carries `adults`, `children`, `infants` (0 for one-type parties) and
`groupTotal` = the price for everyone; `totalAmount` stays groupTotal / adults for adult-only Duffel parties and is
groupTotal / everyone for a mixed party (not shown, the app shows the group total). INTERNAL: a child pays the child
fare (D124, below) and takes a seat, an infant pays 0 and takes no seat; a cabin needs `adults + children` free seats, the fare is the
(adults + children)-th cheapest seat and `groupTotal` = adults x fare + children x `childFare`; the calendar counts the same seats.
The offer GET with other counts than a Duffel offer's: 422 `PASSENGER_COUNT_MISMATCH`.

Booking: every passenger (`passengers[]` of `/api/orders/flight`, `flightPassengers[]` of a package FLIGHT item, the
hold's `passengers[]`) gains `type` ADULT|CHILD|INFANT (null = ADULT) and, for an infant, `infantOf` = the index of
the adult it sits with (default: the first adult without an infant); order adults, children, infants; lists hold up to
18 entries. Bad order, an infantOf that is not a free adult or a party out of range: 422 `INVALID_PASSENGERS`. Counts
per type other than the offer's: 422 `PASSENGER_COUNT_MISMATCH`. The birth date must fit the type on the travel date
(child 2-17, infant under 2, adult 12+; Duffel: on the last flight's departure and equal to the searched age): else 422
`PASSENGER_AGE_MISMATCH` "Yolcunun yaşı seçtiğiniz yolcu türüne uymuyor."; Duffel adults keep the 18+ rule
(`PASSENGER_AGE_UNSUPPORTED` "Bu uçuşta 18 yaşından küçük yolcuları çocuk olarak ekleyin."; Duffel offer passengers are typed by
the ages sent, never Duffel's returned type). A seat (`seats[].passengerIndex` or an INTERNAL `seatNumber`) for an infant: 422
`SEAT_NOT_FOR_INFANT` "Kucaktaki bebek için koltuk seçilmez." Duffel order: the adult carries
`infant_passenger_id` = the infant's Duffel passenger id. INTERNAL: identity (SHGM) for everyone, one hold per adult and
child, none for infants; the infant is written into its adult's item. Service fee per seated passenger (adults +
children). Hold answer `passengers[]` adds `type` and `infantOf`; `adults` counts adults only. Order detail
`flight.passengers[]` adds `type` (and `infantOf`); an INTERNAL adult item with an infant lists both (the infant with
`identityType` and the masked `identityNumber`). Storage: inventory `passengers_json` and package-booking
`duffel_passengers_json` entries gain `type` and `infantOf` (no migration).

#### D124: child fare on Waylo's own flights (FLIGHT-CHILDREN-CONTRACT.md 8)

INTERNAL offers carry `childFare` = `totalAmount` x `waylo.flight.child-fare-percent` / 100 (env
`WAYLO_FLIGHT_CHILD_FARE_PERCENT`, default 75, allowed 1..100; the service does not start outside that range), rounded
HALF_UP to the kuruş per child, always filled (also without children); DUFFEL offers: `childFare` null, the airline's
prices. `groupTotal` = adults x `totalAmount` + children x `childFare` (infants 0). `totalAmount` stays the adult fare per
seat (calendar, sorting, price alerts and the signed offer id unchanged). Example 1.699,00 TL: child 1.274,25 TL.
Internal hold `POST /internal/flight-holds` takes `passengerType` ADULT | CHILD (null = ADULT, case-insensitive): a CHILD
hold's `totalAmount` is the child fare of the signed adult fare (the seat rule still compares with the adult fare:
a dearer seat is 409 `FARE_CHANGED`); `INFANT`: 422 `INFANT_TAKES_NO_SEAT`; anything else: 422 `INVALID_PASSENGER_TYPE`
(never priced as a child). Only the type travels to the seat service, never a birth date. package-booking sends the
type of every seated passenger of a package FLIGHT item (the flat single-passenger fields send none = ADULT) and checks
the birth dates on the travel date before any order row is written: a CHILD who is not 2-17 (or has no birth date) is 422
`PASSENGER_AGE_MISMATCH` and every hold of the order is released. One order item per seated passenger, its amount is the
hold amount, so commission, taxes, promo, points, split shares and refunds follow it; the service fee per seated
passenger is unchanged.


---

## 3. Hotel Service

**Port:** 8083 | **DB:** hotel_db

### Hotels

#### `POST /api/hotels` - Create Hotel

Province names in `city` are stored in Turkish spelling ("Istanbul" is saved as "İstanbul"); districts and foreign cities stay as typed.

```json
// Request
{
  "name": "Waylo Grand Hotel",     // required
  "city": "Istanbul",               // required
  "country": "Turkey",              // required
  "address": "Beyoglu, Istiklal Cd.",// required
  "starRating": 5,                  // required, 1-5
  "description": "Luxury hotel",    // optional
  "latitude": 41.034,               // optional
  "longitude": 28.977               // optional
}

// Response: 201 Created
{
  "success": true,
  "data": {
    "id": "uuid",
    "name": "Waylo Grand Hotel",
    "city": "Istanbul",
    "country": "Turkey",
    "address": "Beyoglu, Istiklal Cd.",
    "starRating": 5,
    "description": "Luxury hotel",
    "latitude": 41.034,
    "longitude": 28.977,
    "active": true,
    "roomCount": 0,
    "createdAt": "...",
    "updatedAt": "..."
  }
}
```

#### `GET /api/hotels/{id}` - Get Hotel
#### `GET /api/hotels` - List All Hotels
Public projection: PUBLISHED, active, organisation ACTIVE. Hotels without an organisation are not public since 30.11 (D48).

#### `GET /api/hotels/cities?q=&limit=` - City typeahead (public)
Cities of the publicly visible hotels (the set `/api/hotels/search` can return), one row per folded city key (case/Turkish letters ignored). Since 30.11 (D50, SEARCH-DISCOVERY-CONTRACT 22) a province row also counts the hotels of its tourist towns (Göreme in Nevşehir, Bodrum in Muğla), and a province with hotels only in its towns ("Muğla") or the region "Kapadokya" gets its own row; the `city` filter of `/api/hotels/search` and `/api/hotels/discover` accepts those names and returns the hotels of the towns. `q` optional (blank: all cities by `hotelCount` desc then name), max 50 chars else `400 INVALID_QUERY`; ranking 0 exact, 1 prefix, 2 word prefix, 3 contains (3+ chars), ties alphabetical. `limit` default 10, clamped 1..50. `city`/`country` are the most frequent stored spelling (tie: the one with Turkish characters, then alphabetical). Response `ApiResponse<List<CitySuggestion>>`, `CitySuggestion { city, country, hotelCount, label }`. Since 31.12 (PERSONA-FIXES 9.6) `label` says where a row leads: the region row has `label: "Kapadokya (Nevşehir)"`, and a query of 3+ characters that is a prefix of a known tourist town without hotels stored under its own name (Kaş, Alaçatı, Side, Ölüdeniz, Uludağ, ...) adds a row `{ city: <province>, label: "Kaş (Antalya)" }` when the province has public hotels; `label` is null for a plain city. Clients show `label` and search with `city`. Since 31.12 (PERSONA-FIXES 12.1) the `hotelCount` of such a district row is the district's own hotels (the folded district name is a whole word of the address or name, the rule of the web/app grouping), `0` when there are none; the row stays.

#### `GET /api/hotels/area?city=` - Province of a city or tourist town (public)
Resolves a typed place to its province (SEARCH-DISCOVERY-CONTRACT 24.1, D52). `city` is required (blank or missing: `400 CITY_REQUIRED`), max 50 chars after trimming else `400 INVALID_QUERY`. A province name in any case or Turkish-letter folding ("istanbul") returns its Turkish spelling ("İstanbul"), a known tourist town returns its province (Göreme gives Nevşehir, Bodrum gives Muğla), anything else returns `province: null`. Response `ApiResponse<AreaResponse>`, `AreaResponse { city, province, airports }` where `city` is the trimmed input and `airports` is the ordered list of IATA codes travellers use for the town (first = usual choice, e.g. Kuşadası gives `["ADB","BJV"]`, Göreme `["NAV","ASR"]`), an empty array when none (SEARCH-DISCOVERY-CONTRACT 24.3).

#### `GET /api/hotels/search` - Search Hotels

| Param | Type | Required | Description |
|-------|------|----------|-------------|
| `city` | String | No | Filter by city |
| `country` | String | No | Filter by country |
| `minStars` | Integer | No | Minimum star rating |

With `checkIn` and `checkOut` (dated search, plus `rooms`, `adults`, `childrenAges`; `adults` missing = one adult per room, more rooms than adults `400 ROOMS_EXCEED_ADULTS`) only hotels with an offer for that exact stay are returned, and each carries `cheapestOffer { totalAmount, currency, nights, roomTypeName, ratePlanName, mealPlan, cancellationPolicy, freeCancellationDaysBefore }`: the lowest-total offer of `GET /api/hotels/{id}/availability` for the same query (ties: availability order). Without dates `cheapestOffer` is absent. (SEARCH-DISCOVERY-CONTRACT 21, D49.)

#### `GET /api/hotels/discover?city=&adults=&rooms=&from=&days=&page=&size=&sort=&minStars=&maxPrice=&childrenAges=` - Hotels with free rooms soon (public)
Guided planner step 2. Candidates = the public hotels `/api/hotels/search?city=&minStars=` returns (same Turkish-letter folding). A hotel is listed only if at least one night in `[from, from + days)` is bookable as a 1-night stay for 1 room and `adults` guests, with exactly the rules of `GET /api/hotels/{hotelId}/availability` (active room type that fits, inventory row not stop-sell with `available >= 1`, active rate plan with an occupancy-resolved rate). `city` optional since 30.11 (missing or blank: every public hotel, D48; it was `400 CITY_REQUIRED` before); `adults` default 2, 1..10 (`400 INVALID_GUESTS`); `from` default today (Europe/Istanbul), past or `days` outside 1..90 (default 30): `400 INVALID_DATES`; `page` default 0, `size` default 10 (1..50), `sort` `price` (default, fromPrice asc) / `rating` (averageScore desc, no reviews last) / `stars` (starRating desc), ties by name; bad page/size/sort: `400 BAD_REQUEST`.
Optional `maxPrice` (decimal > 0, hotel currency; `<= 0` or not a number: `400 INVALID_PRICE`): only hotels whose `fromPrice.amount <= maxPrice` are listed (boundary included); `fromDate` / `availableNights` keep their meaning (cheapest night in the window).
Optional `rooms` (since 31.12, PERSONA-FIXES 13.4; 1..10, default 1, else `400 INVALID_GUESTS`; more rooms than `adults` `400 ROOMS_EXCEED_ADULTS`): `adults` and `childrenAges` are the WHOLE group, spread over `rooms` rooms of one room type and priced per room exactly like `/availability` and `/calendar` (see the multi-room rule at `/availability`); `fromPrice` is the lowest 1-night total for all rooms and a night needs `available >= rooms`. Without `adults` the default is `max(2, rooms)`. Absent `rooms` = 1 (unchanged).
Optional `childrenAges` (since 14.12, D115 family plans; repeated param, up to 10 ages 0..17, else `400 INVALID_GUESTS`): the room must fit the children too and is priced for `adults` + children, exactly like `childrenAges` on `/calendar` and `/availability`. Absent = adults only (unchanged).
Response `ApiResponse<List<HotelDiscoveryItem>>` + header `X-Total-Count` (matching hotels after the `maxPrice` filter, before paging). `HotelDiscoveryItem` = all public `HotelResponse` fields (incl. `averageScore`, `reviewCount`, `coverMediaId`, `coverCredit`) + `fromPrice { amount, currency }` (lowest 1-night total in the window, any rate plan), `fromDate` (that night), `availableNights` (bookable nights in the window).

#### `GET /api/hotels/{id}/calendar?from=&days=&adults=&rooms=&childrenAges=` - Night calendar (public)
Publicly visible hotels only (`404` otherwise). One entry per night of `[from, from + days)`: `CalendarDay { date, available, price { amount, currency } | null }`, where `available`/`price` mean a 1-night stay starting that night is bookable at that lowest total (for `rooms` rooms, i.e. what `/availability` for that night returns as the cheapest offer `totalAmount`). `from` default today (Europe/Istanbul, past: `400 INVALID_DATES`), `days` default 60 (1..120, `400 INVALID_DATES`), `adults` default 2 (1..20), `rooms` default 1 (1..10), `childrenAges` up to 10 ages 0..17 (guest errors: `400 INVALID_GUESTS`; more rooms than adults `400 ROOMS_EXCEED_ADULTS`). `adults` and `childrenAges` are the whole group over the `rooms` rooms (PERSONA-FIXES 13), a missing `adults` is `max(2, rooms)`; `price` is for all rooms. The availability model has no stay restrictions (min stay, closed to arrival) yet, so no such fields are returned. Clients load exact offers for the chosen stay with `/availability`; longer-stay prices are not the sum of calendar prices.

#### `PUT /api/hotels/{id}` - Update Hotel
#### `DELETE /api/hotels/{id}` - Delete Hotel (204)
#### `POST /api/hotels/{id}/deactivate` - Deactivate Hotel
#### `POST /api/hotels/{id}/activate` - Activate Hotel

### Amenities and accessibility (since 31.12, DECISIONS-3112-CONTRACT section 5, V24)

Filter `amenities` on `GET /api/hotels/search` (dated and undated) and `GET /api/hotels/discover`: codes of the catalogue, comma separated or repeated, at most 30. Every chosen code must be there (AND). A hotel level code must be on the hotel; a room level code must be on one ACTIVE room type that has all chosen room level codes, and in a dated search or discover only offers of such room types count, so `cheapestOffer` / `fromPrice` belong to a matching room. Resolved in the database (`amenity_codes @> ARRAY[...]`, GIN indexes on `hotels` and `room_types`), then only those hotels are loaded. An unknown code: `400 INVALID_AMENITY` (clients drop unknown codes of the address before asking).

#### `GET /api/hotels/amenity-catalogue` - Fixed catalogue (public)
`ApiResponse<List<{ code, group, level, nameTr, nameEn }>>` in display order. `group`: `GENERAL`, `POOL_WELLNESS`, `FAMILY`, `ROOM`, `FOOD`, `BUSINESS`, `ACCESSIBILITY`; `level`: `HOTEL` or `ROOM`.

#### `GET /api/hotels/{id}/amenities?includeInactive=` - What the hotel entered
Public for a readable hotel (same rule as the hotel detail, `404` otherwise); `includeInactive=true` needs `HOTEL_MANAGE` and also lists inactive room types. Response `{ hotelId, hotelCodes, roomTypes: [{ roomTypeId, name, codes }], access: { accessibleRooms, narrowestDoorCm, entranceSteps }, accessibilityEntered }`. `accessibilityEntered` is true only when the hotel chose an accessibility code (hotel or room) or entered one of the three numbers; null numbers mean "not entered". Clients then show "Bu otel erişilebilirlik bilgisi girmedi." and never derive accessibility from other fields.

#### `PUT /api/hotels/{id}/amenities` - Replace the hotel's amenities (partner, `HOTEL_MANAGE`)
Body `{ hotelCodes, roomTypes: [{ roomTypeId, codes }], accessibleRooms, narrowestDoorCm, entranceSteps }`. Replaces the hotel codes and the three numbers; a room type missing from `roomTypes` keeps its codes. Codes must exist and have the right level, room types must belong to the hotel, `accessibleRooms` 0..10000, `narrowestDoorCm` 30..300, `entranceSteps` 0..100, else `400 INVALID_AMENITY`. Allowed in every publication state and not part of the reviewed content: publishing does not require it. Response as GET with `includeInactive=true`.

### Rooms

#### `POST /api/hotels/{hotelId}/rooms` - Create Room

```json
// Request
{
  "roomNumber": "101",        // required
  "roomType": "DOUBLE",       // required: SINGLE, DOUBLE, SUITE, DELUXE, FAMILY
  "capacity": 2,              // required, min 1
  "pricePerNight": 450.00,    // required, min 0
  "floor": 1,                 // optional
  "description": "Sea view",  // optional
  "status": "AVAILABLE"       // optional: AVAILABLE, RESERVED, OCCUPIED, MAINTENANCE
}

// Response: 201 Created
{
  "success": true,
  "data": {
    "id": "uuid",
    "hotelId": "hotel-uuid",
    "hotelName": "Waylo Grand Hotel",
    "roomNumber": "101",
    "roomType": "DOUBLE",
    "status": "AVAILABLE",
    "capacity": 2,
    "pricePerNight": 450.00,
    "floor": 1,
    "description": "Sea view",
    "createdAt": "...",
    "updatedAt": "..."
  }
}
```

#### `GET /api/hotels/{hotelId}/rooms/{roomId}` - Get Room
#### `GET /api/hotels/{hotelId}/rooms` - List Rooms for Hotel

#### `GET /api/hotels/{hotelId}/rooms/search` - Search Rooms

| Param | Type | Required | Description |
|-------|------|----------|-------------|
| `roomType` | RoomType | No | SINGLE, DOUBLE, SUITE, DELUXE, FAMILY |
| `status` | RoomStatus | No | AVAILABLE, RESERVED, OCCUPIED, MAINTENANCE |
| `maxPrice` | BigDecimal | No | Maximum price per night |

#### `PUT /api/hotels/{hotelId}/rooms/{roomId}` - Update Room
#### `DELETE /api/hotels/{hotelId}/rooms/{roomId}` - Delete Room (204)
#### `POST /api/hotels/{hotelId}/rooms/{roomId}/status?status=RESERVED` - Update Room Status
#### `GET /api/hotels/{hotelId}/rooms/available-count` - Available Room Count

### Added endpoints (hotel availability, rate plans, room types, inventory, rates, reviews)

Partner endpoints require `ROOM_MANAGE` on the hotel's organization (`HotelAccessGuard.requireRoomManage`, checked through auth-service). Without
`X-User-Id` they return 401, without permission 403, and a hotel with no owning organization is locked (403). Responses use `ApiResponse<T>`
(`{success, data, message, timestamp}`). Enums: `MealPlan` = `ROOM_ONLY | BREAKFAST | HALF_BOARD | FULL_BOARD | ALL_INCLUSIVE`,
`CancellationPolicy` = `FREE_CANCELLATION | NON_REFUNDABLE`, `CatalogStatus` = `ACTIVE | INACTIVE`, `ReviewStatus` = `PUBLISHED | HIDDEN`.

#### `GET /api/hotels/{hotelId}/availability` - Priced availability (public)

Query: `checkIn` (ISO date, required), `checkOut` (ISO date, required), `rooms` (default 1), `adults` (default: one adult per room), `childrenAges` (repeatable int, optional).
Response `data`: `{hotelId, checkIn, checkOut, nights, rooms, adults, childrenAges, occupancy, offers: [{roomTypeId, roomTypeCode, roomTypeName,
maxAdults, maxChildren, maxOccupancy, ratePlanId, ratePlanCode, ratePlanName, mealPlan, cancellationPolicy, freeCancellationDaysBefore, nights,
rooms, occupancy, roomGuests: [{adults, children}], currency, totalAmount, nightly: [{stayDate, amount, currency}]}]}`.

**Several rooms (since 31.12, PERSONA-FIXES 13).** `rooms`, `adults` and `childrenAges` describe the WHOLE group (availability, dated search, calendar, discover, quote). The server spreads it over `rooms` rooms of ONE room type: adults as evenly as possible (the first rooms take one more), then each child goes to the room with the fewest people that may still take a child (the first on a tie). A room type is offered only when every room keeps its `maxAdults`, `maxChildren` and `maxOccupancy`; one room behaves as before. `roomGuests` lists the guests per room in room order, `occupancy` stays the whole group. The price of a night is the SUM over the rooms of the rate for the people in that room (occupancy rule below), the total is the sum of the nights, so `nightly[].amount` is the price of that night for ALL rooms and the list adds up to `totalAmount` (2 rooms, 4 adults = 2 x the 2-person rate; 2 rooms, 5 adults = rate(3) + rate(2)). Stock: every night needs `available >= rooms`. More rooms than adults is `400 ROOMS_EXCEED_ADULTS` ("Her odada en az bir yetişkin olmalı."); a missing `adults` counts one adult per room.
Without offers `emptyReason { code, date, largestRoomGuests, freeRooms }` says why; since 31.12 (PERSONA-FIXES 9.2) `NO_ROOM_TYPE_FOR_GROUP` carries `largestRoomGuests` (the most guests one active room type takes) and `freeRooms` (rooms free on every night of the stay over all room types), both null for the other codes. Since 31.12 (PERSONA-FIXES 13.3) it also carries `roomsNeeded`: the fewest rooms (at most 10 and at most the adults) with which an active room type of the hotel fits the group (stock and price ignored), `null` when no number helps and for the other codes. `emptyReason { code, date, largestRoomGuests, freeRooms, roomsNeeded }`.

#### `POST /api/hotels/{hotelId}/room-types` - Create room type (partner + ROOM_MANAGE)

| Field | Type | Validation |
|-------|------|-----------|
| `code` | String | required, `^[A-Z0-9_]{2,30}$` |
| `name` | String | required, max 120 |
| `description` | String | optional, max 2000 |
| `maxAdults` | Integer | required, 1..20 |
| `maxChildren` | Integer | required, 0..10 |
| `maxOccupancy` | Integer | required, 1..30 |
| `sizeSqm` | Integer | optional, 1..2000 |

Response `RoomTypeResponse`: `{id, hotelId, code, name, description, maxAdults, maxChildren, maxOccupancy, sizeSqm, status, version, createdAt, updatedAt}`.

#### `GET /api/hotels/{hotelId}/room-types` - List room types (partner + ROOM_MANAGE)
#### `GET /api/hotels/{hotelId}/room-types/{roomTypeId}` - Get room type (partner + ROOM_MANAGE)

Query `includeInactive` (default false).

#### `PATCH /api/hotels/{hotelId}/room-types/{roomTypeId}` - Update room type (partner + ROOM_MANAGE)

All fields optional: `name` (not blank, max 120), `description` (max 2000), `maxAdults` (1..20), `maxChildren` (0..10), `maxOccupancy` (1..30),
`sizeSqm` (1..2000), `status` (`CatalogStatus`), `expectedVersion` (Long, optimistic lock, stale -> 409).

#### `POST /api/hotels/{hotelId}/rate-plans` - Create rate plan (partner + ROOM_MANAGE)

| Field | Type | Validation |
|-------|------|-----------|
| `code` | String | required, `^[A-Z0-9_]{2,30}$` |
| `name` | String | required, max 120 |
| `description` | String | optional, max 2000 |
| `mealPlan` | MealPlan | required |
| `cancellationPolicy` | CancellationPolicy | required |
| `freeCancellationDaysBefore` | Integer | optional, 0..365 |

Response `RatePlanResponse`: `{id, hotelId, code, name, description, mealPlan, cancellationPolicy, freeCancellationDaysBefore, status, version, createdAt, updatedAt}`.

#### `GET /api/hotels/{hotelId}/rate-plans` - List rate plans (partner + ROOM_MANAGE)
#### `GET /api/hotels/{hotelId}/rate-plans/{ratePlanId}` - Get rate plan (partner + ROOM_MANAGE)

Query `includeInactive` (default false).

#### `PATCH /api/hotels/{hotelId}/rate-plans/{ratePlanId}` - Update rate plan (partner + ROOM_MANAGE)

All optional: `name`, `description`, `mealPlan`, `cancellationPolicy`, `freeCancellationDaysBefore` (0..365), `status`, `expectedVersion`.

#### `GET /api/hotels/{hotelId}/inventory?from=&to=&roomTypeId=` - Daily inventory (partner + ROOM_MANAGE)

`from`, `to` ISO dates required, `roomTypeId` optional. Response: list of `{id, hotelId, roomTypeId, stayDate, allotment, outOfService, held,
confirmed, available, stopSell, version, updatedAt}`.

#### `PUT /api/hotels/{hotelId}/inventory` - Update daily inventory (partner + ROOM_MANAGE)

Body: `reason` (optional, max 500), `items` (required, 1..400) of `{roomTypeId (required), stayDate (required), allotment (0..10000), outOfService (>=0),
stopSell (Boolean), expectedVersion (Long)}`. Response: updated list of daily inventory rows (fields as above).

#### `GET /api/hotels/{hotelId}/rates?from=&to=&roomTypeId=&ratePlanId=` - Daily rates (partner + ROOM_MANAGE)

`from`, `to` required ISO dates, the two ids optional. Response: list of `{id, hotelId, roomTypeId, ratePlanId, stayDate, occupancy, amount, currency, version, updatedAt}`.

#### `PUT /api/hotels/{hotelId}/rates` - Update daily rates (partner + ROOM_MANAGE)

Body `items` (required, 1..500) of `{roomTypeId (required), ratePlanId (required), stayDate (required), occupancy (required, 1..30),
amount (required, >= 0.01, 10 integer and 2 fraction digits), currency (required, 3 uppercase letters), expectedVersion (Long)}`. Response: updated rate rows.

**Occupancy pricing rule (availability and quotes).** A search for N guests is priced by the exact rate row for occupancy N when one exists.
Otherwise the row with the smallest occupancy M > N on the same (roomType, ratePlan, night) is used, provided M <= the room type's `maxOccupancy`
(the room price applies to fewer guests). There is no downward fallback: a price for 2 never covers 3. Availability and quote share this rule, so
the quote's nightly amounts and total equal the offer's; the quote's `occupancy` stays the requested one. The partner calendar writes only the
`maxOccupancy` price, which therefore covers every occupancy from 1 up to max. No response fields were added.

#### `GET /api/hotels/{hotelId}/rates/currency` - Hotel currency (partner + ROOM_MANAGE)

Response `data`: `{currency}`.

#### `GET /api/hotels/{id}/reviews?page=&size=` - Published reviews (public)

`page` default 0, `size` default 10. Response `data`: `{items: [{id, hotelId, score, text, status, partnerResponse, respondedAt, createdAt,
orderItemId (null), moderationReason (null), moderatedAt (null), reviewerName}], page, size, total, averageScore, reviewCount}`. Private fields are hidden in the public view. `reviewerName` (D135, hotel V26): "Ayşe K.", null for old reviews, "Adımı gösterme" and closed accounts (auth-events USER_DELETED clears it).

#### `GET /api/me/reviewable-hotel-items` - My items I can still review (customer)

Response: list of `{orderItemId, hotelId, hotelName, description, checkIn, checkOut, reviewerName}` (`reviewerName`: the name the review will show, from the order item's guest).

#### `POST /api/me/hotel-reviews` - Write a review (customer)

Body: `orderItemId` (required UUID), `score` (int, 1..5), `text` (optional, max 2000), `hideName` (optional, true = no name stored). Platform ADMIN gets 403. Eligibility is checked against
package-booking-service (`review-eligibility`); response `ReviewResponse` with the owner-visible fields.

#### `GET /api/me/hotel-reviews` - My reviews (customer)

Response: list of `ReviewResponse` (`{id, hotelId, score, text, status, partnerResponse, respondedAt, createdAt, orderItemId, moderationReason, moderatedAt}`).

#### `GET /api/partner/organizations/{orgId}/hotel-reviews?page=&size=` - Organization reviews (partner + HOTEL_READ, or ADMIN)

`page` default 0, `size` default 20. Response: the same `Page` shape as the public list. 403 without access.

#### `POST /api/partner/organizations/{orgId}/hotel-reviews/{id}/response` - Respond to a review (partner + HOTEL_MANAGE on the hotel)

Body `{text}` (required, max 2000). Response `ReviewResponse`.

#### `GET /api/admin/hotel-reviews?status=&page=&size=` - All reviews (ADMIN)

`status` optional (`PUBLISHED | HIDDEN`), `page` default 0, `size` default 20. Response: `Page` of `ReviewResponse`.

#### `POST /api/admin/hotel-reviews/{id}/moderate` - Moderate a review (ADMIN)

Body: `status` (required, `PUBLISHED | HIDDEN`), `reason` (required, max 500). Response `ReviewResponse`.

#### `GET /api/quotes/{id}` - Get a hotel quote (customer)

`X-User-Id` required. Response `QuoteResponse`: `{quoteId, hotelId, roomTypeId, roomTypeCode, roomTypeName, ratePlanId, ratePlanCode, ratePlanName,
mealPlan, cancellationPolicy, freeCancellationDaysBefore, checkIn, checkOut, nights, rooms, adults, childrenAges, occupancy, roomGuests, currency, totalAmount,
nightly, createdAt, expiresAt, expired}`. `roomGuests: [{adults, children}]` (PERSONA-FIXES 13.2) is not stored, it is recomputed from the stored rooms, adults, children and room type with the same split as availability. Quotes created since 31.12 store the nightly amount for ALL rooms (the nights add up to `totalAmount`); older quotes keep their stored numbers. Quotes are created with `POST /api/quotes` (customer, ADMIN gets 403 `ADMIN_CANNOT_PURCHASE`). Body `{hotelId, roomTypeId, ratePlanId, checkIn, checkOut, rooms (1..10), adults (1..20, optional: missing = one per room), childrenAges}` describes the whole group; more rooms than adults is `400 ROOMS_EXCEED_ADULTS`, a group the room type cannot take over `rooms` rooms is `422 ROOM_CAPACITY_EXCEEDED` / `OCCUPANCY_EXCEEDED`. A hold takes `rooms` units of stock per night and the order total is the quote total (nothing multiplies by `rooms` again).


---

## 4. Car Rental Service

**Port:** 8084 | **DB:** car_rental_db

> All responses are wrapped in `ApiResponse<T>`: `{"success": true, "data": {...}, "timestamp": "..."}`. Errors follow the
> `ErrorResponse` format shown in Common Patterns.

### Authentication

| Group | Auth | Description |
|-------|------|-------------|
| Public | None | Branch listings, search offers |
| Customer | `X-User-Id` (JWT) | View own rentals |
| Partner | `X-User-Id` + `FLEET_MANAGE` | Manage own vehicles, branches, rates, and documents |
| Admin | `X-User-Id` (ADMIN role) | Approve/reject photos, view all vehicles |
| Internal | `X-Service-Token` | Car hold management (package-booking-service) |

Individual partners (LegalType=INDIVIDUAL) are **rejected by default** when creating a branch. Set the env var
`CAR_INDIVIDUAL_PARTNERS_ENABLED=true` to allow them.

### Public: Branches and Offers

#### `GET /api/car-branches/{id}` - One Sellable Branch (Public)

No auth. Same `PublicBranchResponse` as one element of the list above, for a branch the list would show; any other id (unknown, inactive, organization not sellable) gives 404 `BRANCH_NOT_FOUND`. Gateway route `/api/car-branches/*` (D120).

#### `GET /api/car-branches?city=&q=` - List Sellable Branches (Public)

No auth. Returns only active branches (and only branches from partners whose organization has at least one
sellable vehicle — `sellable=true`). Returns public fields only (no `active`, `createdAt`, `updatedAt`).

| Param | Type | Required | Description |
|-------|------|----------|-------------|
| `city` | String | No | Filter by city (case-insensitive) |
| `q` | String | No | Typeahead text matched against branch city and name, ignoring case, Turkish letters and diacritics (`ist` finds `İstanbul`, `esenboga` finds `Esenboğa`). Ranked: exact, prefix, word prefix, contains (3+ chars); ties by city then name. Blank = old behaviour (no filtering, ordered by city, name) |

Response: `List<PublicBranchResponse>` — `{id, organizationId, name, city, address, openTime, closeTime}`.

#### `GET /api/car-offers` - Get Vehicle Offers (Public)

No auth. Returns all active offers matching the search criteria. An "offer" represents an available vehicle
matching the requested category, transmission, and dates at the given branches.

| Param | Type | Required | Description |
|-------|------|----------|-------------|
| `pickupBranchId` | UUID | Yes | Pickup branch |
| `returnBranchId` | UUID | Yes | Return branch |
| `pickupAt` | LocalDateTime | Yes | Pickup time (Istanbul local) |
| `returnAt` | LocalDateTime | Yes | Return time (Istanbul local) |
| `driverAge` | int | No | Driver age (default 18) |

Response: `List<OfferResponse>` — `{pickupBranchId, returnBranchId, organizationId, category, transmission,
exampleModel, seatCount, fuelType, chargeableDays, dailyRate, oneWayFee, totalAmount, currency, depositAmount,
kmLimitPerDay, extraKmFee, minDriverAge, minLicenseYears, authorizationDocumentNumber}`.

#### `GET /api/car-offers/city` - Offers of Every Rental Company in a City (Public)

No auth. Params `city` (required), `pickupAt`, `returnAt` (Istanbul local), `driverAge` (all required). Same branch set
as `GET /api/car-branches?city=` (city folded, so `istanbul` finds `İstanbul`; active branch; sellable organization),
at most 20 branches. Pickup and return at the same branch; every branch uses exactly the rules of `/api/car-offers`. A
branch that rejects the request (closed at that hour, ...) is skipped; when every branch rejects it the same error as
`/api/car-offers` is returned (for example `422 INVALID_TIME`). A city without sellable branches returns `[]`.

Response: `List<CityOfferResponse>` = every `OfferResponse` field plus `branchName`, `branchAddress`, `companyName`
(organization name from auth, the branch name when unknown). Sorted by `totalAmount`, then company name, then branch name.

#### `GET /api/car-offers/unavailable` - Categories That Cannot Be Offered (Public)

Same parameters as `/api/car-offers`. For every (category, transmission) of the branch's organization that has a rate and
at least one sellable unit but is not in the offers for the requested times, so the client can say why:
`{category, transmission, exampleModel, seatCount, fuelType, dailyRate, currency, reason, minDriverAge, freeFrom, freeUntil}`.
`reason`: `FULLY_BOOKED` (no free unit; `freeFrom/freeUntil` = the first stretch of at least one day inside the requested
period in which a unit is free, extended while it stays free, else the first free stretch of the requested length within
30 days after the requested pickup, else null; same availability rules and buffers as the offers) or `DRIVER_TOO_YOUNG`
(`minDriverAge` set, `freeFrom/freeUntil` null). Empty list when the organization is not sellable.

#### `GET /api/car-settings` - Private Listings Gate (Public)

No parameters, no customer data. `{individualListingsOpen}`: whether private persons (`legalType INDIVIDUAL`) can list cars. The
/isletme page and the application form read it to tell private persons before they apply.

### Customer: Rentals

#### `GET /api/rentals/me` - List My Rentals (Customer)

`X-User-Id` required. Returns the authenticated user's rentals, newest first.

Response: `List<RentalResponse>` — `{id, organizationId, customerId, vehicleId, pickupBranchId, returnBranchId,
category, transmission, pickupAt, returnAt, chargeableDays, dailyRate, oneWayFee, totalAmount, currency,
depositAmount, kmLimitPerDay, driverAge, status, holdExpiresAt, createdAt, updatedAt}`.

#### `GET /api/rentals/{id}` - Get Rental (Customer / Admin)

`X-User-Id` required. Customers see their own rentals only.

| Param | Type | Required | Description |
|-------|------|----------|-------------|
| `X-User-Role` | String | No | Pass `ADMIN` to view any rental |

Admins (with `X-User-Role=ADMIN` header) can view any rental by ID.

### Partner: Fleet Management (FLEET_MANAGE)

All partner endpoints are at `/api/partner/organizations/{orgId}`. The caller's `X-User-Id` must hold
`FLEET_MANAGE` on the organization. Branches and vehicles belong to an organization.

#### Branches

##### `POST /api/partner/organizations/{orgId}/branches` - Create Branch (Partner)

Creates a new branch for the organization. 201 Created. Province names in `city` are stored in Turkish spelling ("Istanbul" is saved as "İstanbul").

```json
// Request
{
  "name": "Istanbul Airport Branch",
  "city": "Istanbul",
  "address": "IST Terminal 1",
  "phone": "+902120000000",
  "openTime": "08:00",
  "closeTime": "22:00",
  "active": true
}
```

##### `GET /api/partner/organizations/{orgId}/branches` - List Branches (Partner)

Returns all branches for the organization, newest first.

Response: `List<BranchResponse>` — `{id, organizationId, name, city, address, phone, openTime, closeTime, active, createdAt, updatedAt}`.

##### `PUT /api/partner/organizations/{orgId}/branches/{id}` - Update Branch (Partner)

Updates an existing branch (same body as create).

##### `DELETE /api/partner/organizations/{orgId}/branches/{id}` - Delete Branch (Partner)

Deletes a branch. The endpoint is not yet implemented.

#### Vehicles

##### `POST /api/partner/organizations/{orgId}/vehicles` - Create Vehicle (Partner)

Creates a new vehicle for the organization. 201 Created.

```json
// Request
{
  "homeBranchId": "uuid",
  "plateNumber": "34 ABC 123",
  "brand": "Toyota",
  "model": "Corolla",
  "year": 2024,
  "category": "COMPACT",
  "transmission": "AUTOMATIC",
  "fuelType": "PETROL",
  "seatCount": 5,
  "active": true
}
```

##### `GET /api/partner/organizations/{orgId}/vehicles` - List Vehicles (Partner)

Returns all vehicles for the organization, newest first.

Response: `List<VehicleResponse>` — `{id, organizationId, homeBranchId, plateNumber, brand, model, year, category,
transmission, fuelType, seatCount, active, sellable, missingDocuments, createdAt, updatedAt}`.

`sellable` indicates whether the vehicle can be offered in public searches. `missingDocuments` lists
required document types the vehicle still needs.

##### `PUT /api/partner/organizations/{orgId}/vehicles/{id}` - Update Vehicle (Partner)

Updates an existing vehicle (same body as create).

##### `DELETE /api/partner/organizations/{orgId}/vehicles/{id}` - Delete Vehicle (Partner)

Deletes a vehicle. The endpoint is not yet implemented.

##### `POST /api/partner/organizations/{orgId}/vehicles/{id}/deactivate` - Deactivate Vehicle (Partner)

Sets `active=false` on the vehicle. It will no longer appear in public offers.

##### `POST /api/partner/organizations/{orgId}/vehicles/{id}/activate` - Activate Vehicle (Partner)

Sets `active=true` on the vehicle. It will appear in public offers if all required documents are present.

#### Rates

##### `GET /api/partner/organizations/{orgId}/rates` - List Rates (Partner)

Returns all rates for the organization's branches.

Response: `List<RateResponse>` — `{id, organizationId, branchId, category, transmission, currency, dailyRate,
depositAmount, kmLimitPerDay, extraKmFee, minDriverAge, minLicenseYears}`.

##### `PUT /api/partner/organizations/{orgId}/rates` - Upsert Rates (Partner)

Replaces all rates for the organization. 200 OK with the updated list.

```json
// Request
{
  "items": [
    {
      "branchId": "uuid",
      "category": "COMPACT",
      "transmission": "AUTOMATIC",
      "currency": "TRY",
      "dailyRate": 350.00,
      "depositAmount": 1000.00,
      "kmLimitPerDay": 200,
      "extraKmFee": 5.00,
      "minDriverAge": 21,
      "minLicenseYears": 2
    }
  ]
}
```

#### Season prices (D125, CAR-SEASON-PRICES-CONTRACT)

Same permission as the rates (`FLEET_MANAGE`). A season belongs to one rate: `{id, rateId, name (max 60, optional), validFrom, validTo
(both days included), dailyRate}`. Errors (422): `SEASON_OVERLAP` (message names the other season and its dates),
`INVALID_SEASON_RANGE` (validTo before validFrom), `SEASON_IN_PAST` (validTo before today, Istanbul; the start may be past),
`SEASON_LIMIT` (60 per rate). A rate without a season prices exactly as before.

##### `GET /api/partner/organizations/{orgId}/rates/seasons` - All seasons of the company's rates
##### `GET|POST /api/partner/organizations/{orgId}/rates/{rateId}/seasons` - Seasons of one rate, add one (201)
##### `PUT|DELETE /api/partner/organizations/{orgId}/rates/{rateId}/seasons/{seasonId}` - Change (200) or delete (204) a season

Request of POST and PUT: `{ "name": "Yaz", "validFrom": "2027-06-01", "validTo": "2027-08-31", "dailyRate": 1500.00 }`.

##### `POST /api/partner/organizations/{orgId}/rates/seasons/bulk` - One season for many rates, with preview

Request: exactly one scope of `rateIds` (list), `branchId` or `allRates: true`; `name`, `validFrom`, `validTo`; `action`
`PERCENT` (`value` -90 to 300, applied to each rate's daily price, rounded to the nearest multiple of `rounding` 1, 5, 10 or 50,
at least one step) or `PRICE` (`value` is the daily price); `preview`. Answer: `{ applied, items: [{ rateId, branchId, category,
transmission, currency, currentDailyRate, newDailyRate, conflict: null|OVERLAP|LIMIT, conflictingSeason }] }`. With `preview:
true` nothing is stored. Applying is all or nothing: any conflict answers 422 `SEASON_OVERLAP` or `SEASON_LIMIT` and stores none.
Further 422 codes: `INVALID_SCOPE`, `INVALID_PERCENT`, `INVALID_PRICE`, `INVALID_ROUNDING`, `NO_RATE`.

##### Price lines on offers, holds and rentals

`GET /api/car-offers`, `/api/car-offers/city`, the internal hold (`HoldDto`, now also `dailyRate`) and every rental answer
(customer, partner, internal) carry `priceLines: [{ days, dailyRate, season }]` in rental order, equal neighbours joined (season
`null` = the rate's default price). Day i of a rental starts at pickup + i x 24 h; its calendar day in Europe/Istanbul picks
the season. `totalAmount` = sum of the lines + one-way fee and stays the truth; `dailyRate` = days total / days (two decimals,
HALF_UP) when there is more than one line, else the one price. A rental from before V15 answers one line of its daily rate. A
season change never touches an existing hold or rental.

#### One-Way Routes

##### `GET /api/partner/organizations/{orgId}/one-way-routes` - List Routes (Partner)

Returns all one-way route surcharges.

Response: `List<RouteResponse>` — `{id, organizationId, fromBranchId, toBranchId, fee, currency}`.

##### `PUT /api/partner/organizations/{orgId}/one-way-routes` - Replace Routes (Partner)

Replaces all one-way routes for the organization.

```json
// Request
{
  "routes": [
    {
      "fromBranchId": "uuid",
      "toBranchId": "uuid",
      "fee": 150.00,
      "currency": "TRY"
    }
  ]
}
```

#### Documents

##### `GET /api/partner/organizations/{orgId}/documents` - List Documents (Partner)

Returns all documents (org-level and vehicle-level) for the organization.

Response: `List<DocumentResponse>` — `{id, organizationId, vehicleId, type, documentNumber, validUntil,
status, rejectReason, reviewedBy, reviewedAt, fileName, contentType, sizeBytes, uploadedBy, createdAt, updatedAt}`.

`status` is `PENDING`, `APPROVED`, or `REJECTED`.

##### `POST /api/partner/organizations/{orgId}/documents` - Upload Document (Partner)

Uploads a document. 201 Created.

| Param | Type | Required | Description |
|-------|------|----------|-------------|
| `file` | MultipartFile | Yes | Document file |
| `type` | DocumentType | Yes | RENTAL_AUTHORIZATION, TAX_CERTIFICATE, IDENTITY_DOCUMENT, VEHICLE_REGISTRATION, RENTAL_INSURANCE, TRAFFIC_INSURANCE |
| `documentNumber` | String | Yes | Document number |
| `validUntil` | LocalDate | No | Expiry date (null = no expiry) |
| `vehicleId` | UUID | No | If null, document is org-level; otherwise vehicle-level |

##### `GET /api/partner/organizations/{orgId}/documents/{id}/file` - Download Document (Partner)

Returns the raw file with `Content-Disposition: attachment`.

#### Partner Rentals

##### `GET /api/partner/organizations/{orgId}/rentals` - List Partner Rentals (Partner)

Returns all rentals for the organization's branches, newest first.

Each rental carries `driverLicence` (only for `HELD`/`CONFIRMED` rentals, otherwise `null`; also `null` when the
renter has no licence): `{status: PENDING|APPROVED|REJECTED, licenceClass, expiryDate, fullName, verifiedAt}`. The
snapshot taken when the hold passed the licence gate (columns `licence_class`, `licence_expiry_date`,
`licence_verified_at`, `licence_full_name` on `rentals`, status `APPROVED`) is shown first, the renter's current
licence record only for older rentals without a snapshot. Never contains photos or the birth date (age at pickup is
`driverAge`). Customer rental endpoints return `driverLicence: null`.

#### Partner Status

##### `GET /api/partner/organizations/{orgId}/status` - Partner Status (Partner)

Returns the partner's readiness status.

Response: `{sellable: boolean, missingOrgDocuments: [DocumentType...], individualGateOpen: boolean}`.

### Admin: Documents and Vehicles

#### Car Documents

##### `GET /api/admin/car-documents?status=` - List Documents (Admin)

Lists all documents across all organizations. Filters by `status` (PENDING, APPROVED, REJECTED) if provided.

Response: `List<AdminDocumentResponse>` — `{id, organizationId, vehicleId, type, documentNumber, validUntil,
status, rejectReason, reviewedBy, reviewedAt, fileName, contentType, sizeBytes, uploadedBy, createdAt, updatedAt,
organizationName, legalType, vehicleLabel}`.

##### `GET /api/admin/car-documents/{id}/file` - Download Document (Admin)

Returns the raw file.

##### `POST /api/admin/car-documents/{id}/approve` - Approve Document (Admin)

Approves a document. Changes `PENDING` → `APPROVED`. Requires `X-User-Id` (admin).

##### `POST /api/admin/car-documents/{id}/reject` - Reject Document (Admin)

Rejects a document. Requires `X-User-Id` (admin) and body: `{"reason": "..."}`. Also takes back an APPROVED document ("Onayı geri al"): sales that needed it stop at once (search, offers and holds evaluate APPROVED documents at query time), existing rentals stay.

##### `GET /api/admin/car-documents/number-usage?number=` - Tax number usage (Admin)

`[{organizationId, organizationName}]`: every organization with a TAX_CERTIFICATE of this number (spaces ignored), any status, name null when auth cannot answer. A TAX_CERTIFICATE upload needs a valid VKN (10 digits, checksum) or T.C. kimlik number (11 digits), else 400 `INVALID_TAX_NUMBER` "Geçerli bir vergi ya da T.C. kimlik numarası girin."; the number is stored without spaces.

#### Admin Vehicles

##### `GET /api/admin/car-vehicles` - List All Vehicles (Admin)

Returns all vehicles across all organizations with enrichment.

Response: `List<AdminVehicleResponse>` — `{id, organizationId, homeBranchId, plateNumber, brand, model, year,
category, transmission, fuelType, seatCount, active, organizationName, homeBranchName, sellable, missingDocuments}`.

### Driving Licence (DRIVER-LICENCE-CONTRACT.md)

A car can only be rented with an admin APPROVED driving licence. One record per user; no licence number is stored.
Images are JPEG/PNG only (magic bytes), max 10 MB each, stored like car documents.

#### `GET /api/driver-licence` - Own Licence (Customer)

Authenticated. Response: `{status (PENDING|APPROVED|REJECTED), fullName, licenceClass, birthDate, issueDate,
expiryDate, rejectReason, reviewedAt, createdAt, country, hasExtraFile, waitingRentals, nearestDeadline}`. 404
`DRIVER_LICENCE_NOT_FOUND` if none. DECISIONS-3112: `country` ISO alpha-2 (TR default); `waitingRentals` counts live
rentals ordered on this licence while PENDING, `nearestDeadline` (Instant or null) is the first of their deadlines.

#### `POST /api/driver-licence` - Upload / Replace Licence (Customer)

`multipart/form-data`: `front`, `back` (files), optional `extra` (file: translation or international driving permit),
`country` (ISO alpha-2, default TR), `fullName`, `licenceClass` (B|BE, foreign also OTHER), `birthDate`, `issueDate`,
`expiryDate` (ISO dates). Replaces an existing record and deletes its old files; status becomes PENDING and the
previous review is cleared. A rental that already holds an approved snapshot is not affected. Response: same as GET.
Errors: 400 `INVALID_LICENCE` (field message: age >= 18 today, issueDate on/after the 18th birthday (Turkish licence
only) and not in the future, expiryDate after today and after issueDate, class B/BE (foreign: B/BE/OTHER), country two
letters, fullName 1..200), 400 `EMPTY_FILE`, 413 `FILE_TOO_LARGE`, 415 `UNSUPPORTED_FILE_TYPE` (not JPEG/PNG).

#### `GET /api/driver-licence/files/{front|back|extra}` - Own Licence Image (Customer)

Returns the raw image. 404 `DRIVER_LICENCE_NOT_FOUND`.

#### `DELETE /api/driver-licence` - Delete Licence (Customer, KVKK)

Removes the record and both files. Future rentals need a new upload. 404 `DRIVER_LICENCE_NOT_FOUND`.

#### `GET /api/admin/driver-licences?status=&country=` - List Licences (Admin)

`status` optional (PENDING|APPROVED|REJECTED); with a status the list is oldest first, without it newest first; the
PENDING list is sorted by `nearestDeadline` (none last). `country` optional: TR, FOREIGN (all but TR) or an ISO code.
Response: `List<{id, userId, status, fullName, licenceClass, birthDate, issueDate, expiryDate, rejectReason,
reviewedBy, reviewedAt, createdAt, country, hasExtraFile, waitingRentals, nearestDeadline}>`.

#### `GET /api/admin/driver-licences/{id}/files/{front|back|extra}` - Licence Image (Admin)

#### `POST /api/admin/driver-licences/{id}/approve` - Approve Licence (Admin)

Optional body `{"licenceClass": "B"|"BE"}`, required for a licence sent as OTHER (400 `LICENCE_CLASS_REQUIRED`).
Sets APPROVED and audits `reviewedBy` / `reviewedAt`. 409 `DRIVER_LICENCE_ALREADY_REVIEWED` if already APPROVED.
DECISIONS-3112 2.2: in the same transaction every rental waiting for this licence is checked again with the approved
data (expiry, class, licence years, age at pickup) and gets the licence snapshot; one that fails is cancelled by Waylo
(free, `LICENCE_CHECK_FAILED`).

#### `POST /api/admin/driver-licences/{id}/reject` - Reject Licence (Admin)

Body `{"reason": "..."}` (required, 3..500 chars, trimmed). Sets REJECTED with the reason, audited like approve.
409 `DRIVER_LICENCE_ALREADY_REVIEWED` if already REJECTED. The customer mail names the nearest deadline of a waiting
rental ("... tarihine kadar yeniden yükleyin, yoksa araç ücretsiz iptal edilir.").

Rental responses (`GET /api/rentals/me`, `GET /api/rentals/{id}`, partner rentals) carry `licencePending`,
`licenceDeadlineAt` and `cancelReason` (LICENCE_DEADLINE | LICENCE_CHECK_FAILED | null); the partner's `driverLicence`
is `{status: "PENDING"}` without data while the licence waits.

### Internal: Car Holds

Called by package-booking-service directly (not through gateway). Requires a signed `X-Service-Token`.

#### `POST /internal/car-holds` - Create Car Hold (Internal)

Reserves an available vehicle matching the search criteria. Returns 409 if a hold already exists for the
same criteria (idempotent replay).

```json
// Request
{
  "pickupBranchId": "uuid",
  "returnBranchId": "uuid",
  "category": "COMPACT",
  "transmission": "AUTOMATIC",
  "pickupAt": "2026-12-01T10:00:00",
  "returnAt": "2026-12-05T10:00:00",
  "driverAge": 30,
  "principalUserId": "uuid",
  "idempotencyKey": "co-...",
  "orderCorrelationId": "uuid"
}
```

Response: `{holdId, organizationId, pickupBranchId, returnBranchId, category, transmission, exampleModel,
pickupAt, returnAt, chargeableDays, currency, totalAmount, depositAmount, kmLimitPerDay, status, expiresAt}`.

The hold TTL is configured via `car.holdTtlMinutes` (default 15 minutes).

Licence gate (after the rate lookup, 422 BusinessRule, in this order) on the licence of `principalUserId`:
`DRIVER_LICENCE_REQUIRED` (no record), `DRIVER_LICENCE_PENDING`, `DRIVER_LICENCE_REJECTED`,
`DRIVER_LICENCE_EXPIRED` (expiry before the return date; expiry on the return day is accepted),
`DRIVER_LICENCE_CLASS` (not B/BE), `DRIVER_LICENCE_TOO_NEW` (full years issue date -> pickup date < rate
`minLicenseYears`), `DRIVER_TOO_YOUNG` (age at pickup from the licence birth date < rate `minDriverAge`). The
request `driverAge` is no longer used for the check; the rental stores the age computed from the licence.

#### `POST /internal/car-holds/{id}/confirm` - Confirm Hold (Internal)

Converts the hold into a confirmed rental. Returns 422 if expired or already released.

#### `POST /internal/{hotel|car|bus|flight}-holds/{holdId}/extend` - Extend Hold (Internal)

Used by the split-bill flow (SPLIT-BILL-CONTRACT.md section 4); same `X-Service-Token` as the other internal hold calls.
Paths: `/internal/hotel-holds/{holdId}/extend` (hotel-service), `/internal/car-holds/{id}/extend` (car-rental-service),
`/internal/bus-holds/{id}/extend` (bus-service), `/internal/flight-holds/{id}/extend` (flight-seat-inventory-service).
Body: `{ "until": "2026-11-30T10:00:00Z" }`. A HELD, not yet expired hold gets `until` as its new expiry (the expiry
jobs and seat/vehicle/room blocking use the stored value). `until` must be in the future and at most 24 h 5 min after
the hold was created. Idempotent: an `until` earlier than the current expiry leaves the expiry unchanged. Response: the
normal hold response of that service with the new expiry (`expiresAt` / `holdExpiresAt`).
Errors: 404 unknown hold, 409 `HOLD_NOT_EXTENDABLE` (not HELD, already expired, or `until` not in the future),
409 `HOLD_EXTENSION_TOO_LONG` (more than 24 h 5 min after creation).

#### `POST /internal/car-holds/{id}/release` - Release Hold (Internal)

Cancels the hold and frees the reserved vehicle.

### Car return (DECISIONS-3112 1, car-rental-service)

- `POST /internal/rentals/{id}/pickup` (service token, caller package-booking-service). Body optional `{odometer, fuel}`. Idempotent: a second call
  answers the recorded pickup (`alreadyPickedUp: true`) and only fills missing values. `data`: `{rentalId, pickedUpAt, pickupOdometer, pickupFuel,
  alreadyPickedUp}`. 422 `RENTAL_NOT_CONFIRMED`, `DRIVER_LICENCE_NOT_APPROVED`, `INVALID_FUEL`, `INVALID_ODOMETER`; 404. `POST
  /internal/car-holds/{id}/release` now answers 422 `RENTAL_PICKED_UP` for a picked up rental.
- `GET /api/partner/organizations/{orgId}/rental-states` (fleet manager): `[{rentalId, phase, pickedUpAt, returnRecordedAt, overdue}]`, `phase`
  `TO_PICK_UP`, `ON_RENT`, `RETURN_PENDING` (planned return + 3 h passed without a record), `COMPLETED`, `CANCELLED`.
- `GET /api/partner/organizations/{orgId}/rentals/{id}/return`: `{current, versions, facts}`. A version: `{rentalId, version, returnedAt,
  pickupOdometer, returnOdometer, pickupFuel, returnFuel, condition, note, charges: [{type, amount, note}], chargesTotal, currency, photoIds,
  recordedAt, byOperations, operationsReason, firstRecordedAt, correctableUntil, chargesNotice}`. `facts`: `{rentalId, pickupAt, returnAt,
  pickedUpAt, pickupOdometer, pickupFuel, allowedKm, extraKmFee, currency, phase, moneyNotice}`; `moneyNotice` is "Teslimde QR kodu okutulmamış. Bu
  kiralamanın parası dönüş kaydıyla açılmaz." for a rental without a scan.
- `POST /api/partner/organizations/{orgId}/rentals/{id}/pickup-values` (fleet manager, own rental, picked up): body `{odometer?, fuel?}`, at least
  one. "Teslim bilgileri" after the scan; a value already set is kept (the first entry wins, later corrections go into the return record).
  `data`: the rental `facts`. 422 `RENTAL_NOT_PICKED_UP`, `PICKUP_VALUES_EMPTY`, `INVALID_FUEL`, `INVALID_ODOMETER`; 404 for another company.
- `POST /api/partner/organizations/{orgId}/rentals/{id}/return/photos` (multipart `file`, JPEG/PNG by magic bytes, 10 MB): `{id, fileName,
  contentType, sizeBytes}`. `GET .../return/photos/{photoId}` returns the file.
- `POST /api/partner/organizations/{orgId}/rentals/{id}/pickup/photos` (car return lane 2 A, same file rules): an optional photo at the handover,
  at most 8, after the scan and before the return record (422 `RENTAL_NOT_PICKED_UP`, `PICKUP_PHOTOS_CLOSED`, `TOO_MANY_PHOTOS`). Read through
  `.../return/photos/{photoId}`, by the renter too. Not allowed in a return version's `photoIds` (422 `INVALID_PHOTO`).
- Lane 2: `facts` also carry `orderId`, `pickupPhotoIds`, `lastDayRate` (last day of the rental's price lines, the late-return suggestion),
  `depositAmount` and `depositNotice`. Rental answers (`/api/rentals/me`, `/api/rentals/{id}`) carry `pickedUpAt` and `returnRecorded`.
  `carReturnRecorded` carries `amounts` ("LATE=1600.00;FUEL=300.50") and `currency`; the mail names them.
- `POST /api/partner/organizations/{orgId}/rentals/{id}/return` (201): body `{returnedAt, pickupOdometer?, returnOdometer?, pickupFuel?, returnFuel?,
  condition: NO_DAMAGE|DAMAGE, note?, charges: [{type: LATE|KM|FUEL|DAMAGE|CLEANING|OTHER, amount, note?}], photoIds}`. Return time and condition
  required, DAMAGE needs a note and at least one photo, at most 8 photos, OTHER needs a note. A second call within 24 hours of the first version adds
  a version (all kept); later 422 `RETURN_CORRECTION_CLOSED`. Writes `carRentalReturned` (topic `car-rental-events`) and `carReturnRecorded`
  (`partner-events`, the renter's mail) in the same transaction. Charges are information only: "Bu tutarları Waylo tahsil etmez, depozitonuzdan
  firma düşer."
- `GET /api/rentals/{id}/return` and `GET /api/rentals/{id}/return/photos/{photoId}` (renter only): the current version.
- `GET /api/admin/car-rentals/return-overdue`, `GET|POST /api/admin/car-rentals/{id}/return`, `POST .../return/photos`, `GET
  .../return/photos/{photoId}` (ADMIN): "Dönüşü onaylanmayan kiralamalar"; operations record once, `reason` required (422 `REASON_REQUIRED`, 409
  `RETURN_ALREADY_RECORDED`). No automatic release; the company gets one reminder a day, at most 5.

### Customer Car Orders (via Package Booking Service)

#### `POST /api/orders/car` - Create Car Order (Customer)

`X-User-Id` required. Calls car-rental-service to place a hold, then creates an order with the held price.

```json
// Request
{
  "pickupBranchId": "uuid",
  "returnBranchId": "uuid",
  "category": "COMPACT",
  "transmission": "AUTOMATIC",
  "pickupAt": "2026-12-01T10:00:00",
  "returnAt": "2026-12-05T10:00:00",
  "driverAge": 30
}
```

Response: `{success, data: {id, customerId, status, currency, totalAmount, notes, version, holdExpiresAt,
items:[{id, orderId, vertical: "CAR", supplierOrganizationId, productRef: pickupBranchId, fulfillmentRef: holdId,
description: "ExampleModel (TurkishCategory, TurkishTransmission), X gun", unitAmount, quantity, currency,
pickupAt, returnAt}], createdAt, updatedAt}}`

Errors: 401 no identity, 403 ADMIN_CANNOT_PURCHASE, 409 HOLD_CONFLICT (car-rental-service returned 409, e.g. NO_VEHICLE_AVAILABLE for the slot), 422 BUSINESS_RULE_VIOLATION (car-rental-service 422: ROUTE_NOT_OFFERED, DRIVER_TOO_YOUNG, OUTSIDE_BRANCH_HOURS, INVALID_TIME, NO_RATE, INDIVIDUAL_PARTNERS_DISABLED, PARTNER_NOT_SELLABLE, DRIVER_LICENCE_REQUIRED, DRIVER_LICENCE_PENDING, DRIVER_LICENCE_REJECTED, DRIVER_LICENCE_EXPIRED, DRIVER_LICENCE_CLASS, DRIVER_LICENCE_TOO_NEW; the car code and message are passed through unchanged). Same request from the same user within the hold TTL returns the same hold (idempotent).
503 if car-rental-service is unavailable.

#### `GET /api/orders/{id}` - Get own order (403 if not owner)
#### `GET /api/orders` - List caller's own orders
#### `POST /api/orders/{id}/cancel` - Cancel own order

Cancelling releases the car hold via the payment escrow refund flow.

---

## 5. Package Booking Service

**Port:** 8085 | **DB:** package_booking_db

> The `/api/bookings` endpoints below are legacy and internal-only (see "Legacy bookings"). Customers use
> `/api/orders/hotel`, `/api/orders/car`, `/api/orders/flight`, `/api/orders/bus` and `/api/orders/package`. Legacy `/api/bookings` responses carry a `Deprecation: true` header.

#### `POST /api/bookings` - Create Booking

```json
// Request
{
  "customerId": "customer-uuid",              // required
  "flightId": "flight-uuid",                  // optional
  "hotelReservationId": "hotel-res-uuid",     // optional
  "vehicleReservationId": "vehicle-res-uuid", // optional
  "notes": "Honeymoon package"                // optional
}

// Response: 201 Created - status defaults to PENDING
{
  "success": true,
  "data": {
    "id": "uuid",
    "customerId": "customer-uuid",
    "flightId": "flight-uuid",
    "hotelReservationId": "hotel-res-uuid",
    "vehicleReservationId": "vehicle-res-uuid",
    "status": "PENDING",
    "totalPrice": null,
    "notes": "Honeymoon package",
    "createdAt": "...",
    "updatedAt": "..."
  }
}
```

#### `GET /api/bookings/{id}` - Get Booking
#### `GET /api/bookings` - List All
#### `GET /api/bookings/customer/{customerId}` - By Customer

#### `GET /api/bookings/search` - Search Bookings

| Param | Type | Required | Description |
|-------|------|----------|-------------|
| `customerId` | UUID | No | Customer filter |
| `status` | BookingStatus | No | PENDING, CONFIRMED, CANCELLED, FAILED, PARTIALLY_CONFIRMED |

#### `PUT /api/bookings/{id}` - Update Booking
#### `DELETE /api/bookings/{id}` - Delete Booking (204)
#### `POST /api/bookings/{id}/status?status=CONFIRMED` - Update Status
#### `POST /api/bookings/{id}/cancel` - Cancel Booking

### Orders (customer)

`X-User-Id` is set by api-gateway from a verified JWT. There is no generic `POST /api/orders` any more
(removed: it trusted client prices). Prices come from the server-side hotel hold.

#### `POST /api/orders/hotel` - Create hotel order (201)

Body: `{ "quoteId": "uuid", "notes": "optional", "guestFirstName": "optional", "guestLastName": "optional" }`. Price/currency come from the hotel-service hold, client price
fields are ignored. Repeating the same quote returns the same order. Errors: 401 no identity,
403 `ADMIN_CANNOT_PURCHASE` (platform ADMIN), 404/409/422 passed through from hotel-service (hold rejected, inventory
unavailable), 503 `HOTEL_SERVICE_UNAVAILABLE`.
Optional lead guest `guestFirstName`/`guestLastName` (trimmed, 1-80 letters incl. Turkish, spaces, hyphen, apostrophe; else 400 `GUEST_NAME_INVALID`; null when absent) is stored in the item's passenger name columns. Package `items[]` of vertical HOTEL accept the same two fields.
Hotel order items carry `adults`, `childrenCount` (from the hold) and `guestFirstName`/`guestLastName`; partner order items carry `adults`, `childrenCount`, `passengerFirstName/LastName`; `RedeemResponse` adds `guestFirstName, guestLastName, adults, childrenCount`; the internal hotel hold response adds `adults` and `childrenAges` (list).
Response: `{success, data: {id, customerId, status, currency, quoteId, totalAmount, notes, version, holdExpiresAt,
items:[{id, orderId, vertical, supplierOrganizationId, productRef, fulfillmentRef, description, unitAmount, quantity,
subtotal, currency, createdAt}], createdAt, updatedAt}}`.

#### `POST /api/orders/car` - Create car order (201)

Body: `{ "pickupBranchId": "uuid", "returnBranchId": "uuid", "category": "COMPACT", "transmission": "AUTOMATIC",
"pickupAt": "2026-12-01T10:00:00", "returnAt": "2026-12-05T10:00:00", "driverAge": 30 }`. category and transmission
are optional (any match). Calls car-rental-service to place a hold, then creates an order with the held price.
Errors: 401 no identity, 403 `ADMIN_CANNOT_PURCHASE`, 422 if no vehicle available, 503 `CAR_RENTAL_SERVICE_UNAVAILABLE`.
Idempotent on the same (userId, pickupBranchId, returnBranchId, pickupAt, returnAt) key.
Response: same shape as hotel order with `vertical: "CAR"`, `productRef` = pickupBranchId, `fulfillmentRef` = holdId,
`description` = "ModelName (CategoryLabel, TransmissionLabel), X gun", and `pickupAt`/`returnAt` set.

#### `GET /api/orders/{id}` - Get own order (403 if not owner)
#### `GET /api/orders` - List caller's own orders

Every order item also carries `checkIn` and `checkOut` (yyyy-MM-dd): the stay dates of a HOTEL item, null for other verticals (NEXT-TRIP-CONTRACT 1, D117).

Every order item also carries `hotelId` (HOTEL, from the hold), `pickupBranchId` (CAR, = productRef) and `returnBranchId` (CAR, from the hold); null for other verticals and on orders created before V30 (BOOKING-DOCUMENT-CONTRACT 4, D120). Partner and internal responses are unchanged.

#### `POST /api/orders/{id}/cancel?expectedVersion=0` - Cancel own order

`expectedVersion` optional, stale -> 409 `CONCURRENT_MODIFICATION`. Already `CANCELLED`/`FAILED` -> 422.
Cancelling releases the hotel hold (and car hold).

### Legacy bookings: internal only

`/api/bookings/**` is no longer a customer API and is **deprecated**: every response carries a `Deprecation: true` header (`LegacyBookingAccessFilter`; use `/api/orders`). Allowed: calls carrying a valid `X-Internal-Token` (saga,
notification-service) and read-only GET/HEAD by a gateway-verified ADMIN. Everything else gets 403.

### Legal acceptance of the order documents (DECISIONS-3112 6.4, LEGAL-DRAFTS-CONTRACT section 4, V34)

| Method | Path | Who | Result |
|---|---|---|---|
| POST | `/api/orders/{id}/legal-acceptance` `{ documentVersion, channel: WEB\|APP, shareId? }` | order owner (no shareId) or a member of the split (shareId) | 200 the stored row `{ id, orderId, shareId, userId, documentVersion, channel, acceptedAt, documents }`, idempotent per order, user, share and version. The server appends the accepted documents from the order's items to the version (`taslak-2027-01-01-1\|OBF+MSS+PT`; OBF pre-information form, MSS distance sales contract, PT package tour information form and contract); `documents` lists them. 403 not owner or member, 404 order or share, 422 `DOCUMENT_VERSION_INVALID` (empty, over 48 characters or containing `\|`), `CHANNEL_INVALID`. |
| GET | `/api/orders/{id}/legal-acceptance` | signed in | 200 the caller's rows for the order. |
| DELETE | `/api/orders/{id}/legal-acceptance?shareId=&channel=WEB\|APP` | as POST | 204. i3: the box was unticked. The stored acceptance stays as evidence, an untick row (V44 `order_legal_acceptance_changes`) makes it stop counting until the box is ticked again (POST then adds a tick row). `accepted` of the internal check and `LEGAL_ACCEPTANCE_REQUIRED` follow the newest change. No-op without an acceptance. 409 `ACCEPTANCE_LOCKED` once the order is no longer PENDING (paid, cancelled, expired) or the share is PAID or REFUNDED: the acceptance then belongs to that payment, and a tick after it writes no change row either. |
| GET | `/internal/orders/{id}/legal-acceptance?userId=&shareId=` | service token | 200 `{ accepted, required }`. |

With `waylo.legal.require-acceptance=true` (package-booking, default false) `POST /api/payments/orders/{id}/intent` and
`POST /api/orders/{id}/split/shares/{shareId}/payment-intent` answer 422 `LEGAL_ACCEPTANCE_REQUIRED` without a stored row for the
payer (whole order or that share). payment-service lets the payment through when the check itself fails (logged).

### Partner order items

#### `GET /api/partner/organizations/{organizationId}/order-items`

Query: `status` (PENDING|CONFIRMED|CANCELLED|FAILED, optional), `from`, `to` (ISO dates, UTC, inclusive, on order
creation time), `page` (default 0), `size` (default 20, max 100). Routed by the gateway to package-booking-service
for this exact path shape only. Only items whose `supplierOrganizationId` equals the path organization are returned,
newest first.
Authorization: caller `X-User-Id` must hold `RESERVATION_READ` on the organization (auth-service `GET /internal/access`;
granted to ORGANIZATION_OWNER, HOTEL_OWNER, HOTEL_MANAGER, HOTEL_STAFF). Status codes: 200, 401 no identity,
403 not a member / no permission, 503 `AUTHORIZATION_UNAVAILABLE` (auth-service unreachable, fails closed).
```json
{ "success": true, "data": { "items": [ { "orderItemId": "uuid", "orderId": "uuid", "orderStatus": "CONFIRMED",
  "orderCreatedAt": "...", "description": "...", "amount": 200.00, "currency": "USD", "fulfillmentRef": "uuid" } ],
  "page": 0, "size": 20, "total": 1 } }
```
No guest name, email, phone, payment data or other items are returned (no CRM lookup is done).

### Special requests (D129, SPECIAL-REQUESTS-CONTRACT.md)

| Method | Path | Who | Result |
|---|---|---|---|
| PUT | `/api/orders/{orderId}/items/{itemId}/special-request` `{ text?, guestNames?: string[][] (per room, room 1 without the lead), leadFirstName?, leadLastName? }` | order owner; order PENDING (HOTEL/CAR/BUS), or CONFIRMED HOTEL until the check-in day (names only, contract 4.1: logged, hotel mailed, at most 5) | 200 `{ orderItemId, orderId, vertical, text, guestNames, status: OPEN\|null, answerNote, answeredAt, namesChangedAt }`; both empty deletes (data null). 422 `SPECIAL_REQUEST_INVALID` (over 500, `<`/`>`, a link, bad guest name, more names than a room holds), `SPECIAL_REQUEST_CLOSED` (order not PENDING, or the text changed after payment), `GUEST_NAMES_CLOSED` (after the check-in day or cancelled), `SPECIAL_REQUEST_NOT_SUPPORTED` (FLIGHT, TOUR), `SPECIAL_REQUEST_LIMIT`; 404 not the owner |
| GET | `/api/orders/{orderId}/special-requests` | order owner | 200 list as above (erased rows left out) |
| GET | `/api/partner/organizations/{orgId}/special-requests?status=OPEN\|ALL` | RESERVATION_READ | 200 rows of CONFIRMED orders, newest first, with `fulfillmentRef`, `description`, `startsAt` |
| POST | `/api/partner/organizations/{orgId}/special-requests/{orderItemId}/answer` `{ decision: ACCEPTED\|DECLINED, note? }` | RESERVATION_REDEEM | 200 the row; 422 `SPECIAL_REQUEST_NOT_OPEN` (answered, erased or order not CONFIRMED), `SPECIAL_REQUEST_INVALID` (note over 200, HTML, link); event `SPECIAL_REQUEST_ANSWERED` (partner-events, token `specialRequestAnswered`) |

`ORDER_PAID` items carry `specialRequest` and `otherGuests` (names joined) for the confirmation and the new-order mail.

### Added endpoints (orders, vouchers, admin orders, bookings)

#### `POST /api/orders/flight` - Create flight order (customer, 201)

Platform ADMIN gets 403 `ADMIN_CANNOT_PURCHASE`. Body (`FlightOrderCreateRequest`): `offerId` (required, max 600, from `GET /api/flight-offers`),
`seatNumber` (optional, max 5), `passengerFirstName` (required, max 80, letters, space, apostrophe, hyphen), `passengerLastName` (same rules),
`promoCode` (optional, max 50), `seats` (optional, DUFFEL offers only, `[{segmentIndex, designator}]` at most one per segment,
from `GET /api/flight-offers/{offerId}/seat-map`; INTERNAL offers 422 `SEATS_NOT_SUPPORTED`, taken seat 409 `SEAT_UNAVAILABLE`).
The FLIGHT item of `POST /api/orders/package` takes the same `seats`. Response `data`: `OrderResponse` (same as the other order creators).
Passenger identity (SHGM, PASSENGER-IDENTITY-CONTRACT.md section 4): `identityType` (required, `TCKN | PASSPORT`), `identityNumber` (required, max 30),
`nationality` (ISO 3166-1 alpha-2, required for PASSPORT, never TR). Same rules as bus passengers (TCKN checksum, passport 5..20 A-Z 0-9);
errors 400 `INVALID_IDENTITY` (message names the passenger, never the value). Checked before the flight hold, passed to the hold and stored on the item.
`items[].flight` adds `identityType`, `identityNumber` (masked: `*******1234` TCKN, `****5678` passport) and `nationality` (null for TCKN).
FLIGHT items of `POST /api/orders/package` take the same three fields (checked for every item before any hold; error carries `itemIndex`).
The same identity may appear on several flight items of one package (outbound and return of one passenger).

#### `POST /api/orders/bus` - Create bus order (customer, 201)

ADMIN gets 403. Body (`BusOrderCreateRequest`): `tripId` (required UUID), `fromSeq` (int, >=0), `toSeq` (int, >=1), `passengers` (required, 1..5 of
`{seatNo (int >=1), name (required, 2..150), gender (required, FEMALE|MALE), identityType (required, TCKN|PASSPORT),
identityNumber (required, max 30), nationality (ISO 3166-1 alpha-2, required for PASSPORT, never TR)}`), `promoCode` (optional, max 50).
Passenger identity (U-ETDS): TCKN = 11 digits, first digit not 0, both check digits valid; PASSPORT = 5..20 characters A-Z 0-9 (upper-cased, spaces removed).
Errors (400): `INVALID_IDENTITY` (message names passenger index and seat, never the value), `DUPLICATE_IDENTITY` (same identity twice in one booking).
The same rules apply to BUS items of `POST /api/orders/package`. The identity is checked here before the bus hold and again by bus-service.
DECISIONS-3112 3.1: every passenger also sends `birthDate` (ISO day). A passenger under 18 on the departure day (Europe/Istanbul)
sends `guardianName` (2..150) and `guardianPhone`, or `guardianSeatNo` (an adult of the same purchase, then only `guardianPhone`).
Errors (422, from bus-service): `INVALID_BIRTH_DATE` (missing, after the departure day or over 120 years), `GUARDIAN_REQUIRED`;
the message starts with `Passenger N (seat S):` and never carries the values. Tickets sold before the rule have no birth date.

#### `POST /api/orders/package` - Create multi-item order (customer, 201)

ADMIN gets 403. Body (`PackageOrderCreateRequest`): `items` (required, 1..10), `promoCode` (optional, max 50), `notes` (optional, max 1000).
Each item: `vertical` (required, `HOTEL | FLIGHT | CAR | BUS`) plus the fields of that vertical's single-item request:
HOTEL `quoteId`; CAR `pickupBranchId, returnBranchId, category, transmission, pickupAt, returnAt, driverAge`;
FLIGHT `offerId, seatNumber, passengerFirstName, passengerLastName`; BUS `tripId, fromSeq, toSeq, passengers`.
Only the fields that belong to the item's vertical are read. Which of them are mandatory per vertical is enforced in the service, not by annotations, so
the failure mode of a missing field was not documented precisely.

Several passengers (FLIGHT-SUPPLIER-CONTRACT.md section 10.2): a FLIGHT item may send `flightPassengers` (1..9 of `{firstName, lastName,
identityType, identityNumber, nationality, seatNumber?}`, same rules as the flat fields) instead of the flat passenger fields; both
together: 400 `BAD_REQUEST` "Use either flightPassengers or the single passenger fields". The item becomes one order item and one
hold per passenger, in list order; any failure releases every hold, the error keeps the cart `itemIndex` and names "passenger k".
Before any hold: 400 `DUPLICATE_IDENTITY` (same identity number twice in one item, or on two FLIGHT items with the same `offerId`),
400 `DUPLICATE_SEAT` (same seat twice in one item). `POST /api/orders/flight` stays single-passenger.

`OrderResponse`: `{id, customerId, status, currency, quoteId, totalAmount, notes, version, items: [OrderItemResponse], createdAt, updatedAt, holdExpiresAt}`.
`OrderItemResponse` includes `{id, orderId, vertical, supplierOrganizationId, productRef, fulfillmentRef, description, unitAmount, quantity, subtotal,
currency, createdAt, pickupAt, returnAt, flight: {flightNumber, departureAt, arrivalAt, seatNumber, passengerFirstName, passengerLastName, pnr, ticketNumber, supplier},
grossAmount, discountAmount, discountFundedBy, netAmount, taxAmount, promoCode, cancellationPolicy, cancelFreeHoursBefore, freeCancellationUntil (Instant: FREE_UNTIL = serviceStart - hours, FREE_CANCELLATION = serviceStart, null for NON_REFUNDABLE or unknown start), cancelOutcome, refundAmount}`. Hotel hold response also carries `freeCancellationDaysBefore` (nullable).

#### `GET /api/orders/{id}/cancellation-preview` - Preview cancellation (customer)

Owner only. Response `data`: `{orderId, cancellable, blockedReason, currency, totalRefund, items: [{orderItemId, description, policy, freeHoursBefore,
outcome, chargedAmount, refundAmount}], payerRefunds: [{userId, displayName, amount}]}`. `payerRefunds` (PERSONA-FIXES 12.11): every payer's
part of `totalRefund` of a split order from payment-service's stored allocation rows, the owner first; empty for a single payer order.

#### `GET /api/orders/{orderId}/items/{itemId}/cancel-quote` - Quote of one item cancel (customer)

Owner only. Serves DUFFEL flight items (DUFFEL-ADAPTER-CONTRACT 3.5: airline quote with `quoteId`, `expiresAt`, supplier fields) and, since
D105 (ITEM-CANCEL-CONTRACT.md), HOTEL, CAR and BUS items of a CONFIRMED order: `data` `{quoteId: null, refundTry, refundTo: "card", expiresAt: null,
supplierRefund: null, supplierCurrency: null, message}`; `refundTry` is the escrow preview under the item's cancellation policy now (0 after the free
window or for NON_REFUNDABLE), `message` is set only for a bus open ticket. Errors: 409 `CANCEL_NOT_AVAILABLE` (other items, order not CONFIRMED),
409 `ALREADY_CANCELLED`, 422 `SPLIT_OPEN`, `BUS_DEPARTED`, `ESCROW_ALREADY_RELEASED`, 403/404. Since 12.11 also `payerRefunds: [{userId, displayName,
amount}]` (split order: every payer's part of `refundTry`, else empty).

#### `POST /api/orders/{orderId}/items/{itemId}/cancel` - Cancel one item (customer)

Owner only. Body optional `{quoteId}`; `quoteId` is required only for DUFFEL items (400 `VALIDATION_ERROR` when missing there). HOTEL, CAR and BUS
items cancel at once: escrow cancel of that item (refund inside the free window, release to the partner otherwise), inventory given back, item
vouchers voided, `cancelOutcome` set. The order stays CONFIRMED while another item is active and ends CANCELLED when none is left; the
`ORDER_CANCELLED` event is published either way (with `payerRefunds` of a split order, 12.11). Response `data`: `CancelQuoteResponse` with
`refundTry` = refunded amount and `payerRefunds`. A second call answers
409 `ALREADY_CANCELLED`. The whole-order cancel and its preview are unchanged.

#### `GET /api/orders/{id}/vouchers` - Order vouchers (customer)

Owner only. Response: list of `{voucherId, orderItemId, description, payload, status, validFrom, validUntil, redeemedAt}`.

#### `POST /api/partner/organizations/{organizationId}/vouchers/redeem` - Redeem a voucher (partner + RESERVATION_REDEEM)

Body `{payload}` (required, max 200, the QR payload). Permission is checked through auth-service (fails closed with 503 `AUTHORIZATION_UNAVAILABLE`).
Response `data`: `{voucherId, orderItemId, description, amountReleased, currency, redeemedAt}`. Redeeming releases the escrow of that item.

DECISIONS-3112 1.1 (CAR): body also takes optional `pickupOdometer` (0 to 9999999) and `pickupFuel` (eighths, 0 to 8). A CAR item is not
released at the scan: package-booking calls `POST /internal/rentals/{rentalId}/pickup` (car-rental-service) inside the scan transaction, marks the
item `picked_up_at`, sends no loyalty event and answers `amountReleased: null`, `rentalId` (the rental, for the "Teslim bilgileri" form), `notice: "Araç teslim edildi. Ödemeniz araç dönünce açılır."`. A
refusal of car-rental (e.g. 422 `DRIVER_LICENCE_NOT_APPROVED`, `RENTAL_NOT_CONFIRMED`) rolls the voucher back. Every cancel path (order, item, quote,
preview, split) refuses a picked up car with 422 `RENTAL_PICKED_UP` "Araç teslim alındı, kiralama iptal edilemez." (preview: `blockedReason`), under
the voucher-then-item row locks the scan takes.

#### `GET /api/partner/organizations/{organizationId}/car-money` - Money state of picked up car items (partner + RESERVATION_READ)

DECISIONS-3112 1.7. `data`: list of `{orderItemId, orderId, rentalId, pickedUpAt, returnRecordedAt, returnReleasedAt, state}`, `state` one of
`HELD_UNTIL_RETURN` ("Araç dönünce açılır"), `RELEASING` (return recorded, payment not reached yet: "Para açılıyor"), `RELEASED`, `REFUNDED`
(payment answered 409/422 to the release, e.g. a staff refund), `CANCELLED`. Items scanned before the change are not listed.

#### `GET /api/orders/{orderId}/car-returns` - Same list for the order owner (customer)

Owner only (404 otherwise). Used by the order page to find the rental of a picked up car.

#### `GET /api/partner/organizations/{organizationId}/order-items` - fields added

Items also carry `pickupAt, returnAt, vertical, checkIn, checkOut, passengerFirstName, passengerLastName, voucherStatus, cancelOutcome, refundAmount`
(`PartnerOrderItemResponse`). Permission `RESERVATION_READ`.
D118: `curatedPackageId` (UUID) and `curatedPackageTitle` (current package title) are set when the order was bought through a
ready-made package (`orders.curated_package_id`), both null otherwise. The panel shows them as "Hazır paket: {title}".

#### `GET /api/admin/orders?status=&vertical=&from=&to=&page=&size=` - All orders (ADMIN)

`status` (`OrderStatus`), `vertical` (`HOTEL | FLIGHT | CAR | BUS`), `from`/`to` (ISO dates) are optional, `page` default 0, `size` default 20.
Response `data`: `{items: [{id, customerId, status, paymentState, currency, totalAmount, createdAt, items: [{id, vertical, description, netAmount,
promoCode, cancelOutcome, refundAmount, flightNumber, seatNumber, passengerFirstName, passengerLastName, identityType, identityNumber,
nationality}]}], page, size, total}` (flight fields null for other verticals; the admin flight manifest sees the full `identityNumber`).
403 `Administrator role required` otherwise. `code` (8 hex characters, `#` and case ignored) searches the id range with that prefix on the primary
key (12.12).

#### `GET /api/bookings/flight/{flightId}` - Legacy bookings by flight

Legacy and internal-only like the rest of `/api/bookings/**` (see "Legacy bookings" below). Returns `List<PackageBookingResponse>`
`{id, customerId, flightId, hotelReservationId, vehicleReservationId, status, totalPrice, notes, createdAt, updatedAt}`.


---

## 6. Pricing Service

**Port:** 8086 | **DB:** pricing_db

#### `POST /api/pricing-rules` - Create Pricing Rule

```json
// Request
{
  "name": "Economy Flight Base",           // required
  "pricingType": "FLIGHT",                 // required: FLIGHT, HOTEL, CAR_RENTAL, PACKAGE_DISCOUNT
  "basePrice": 1200.00,                    // required, min 0
  "discountPercentage": 10.0,              // optional
  "currency": "TRY",                       // required, exactly 3 chars
  "description": "Standard economy fare"   // optional
}

// Response: 201 Created - active defaults to true
{
  "success": true,
  "data": {
    "id": "uuid",
    "name": "Economy Flight Base",
    "pricingType": "FLIGHT",
    "basePrice": 1200.00,
    "discountPercentage": 10.0,
    "currency": "TRY",
    "active": true,
    "description": "Standard economy fare",
    "createdAt": "...",
    "updatedAt": "..."
  }
}
```

#### `GET /api/pricing-rules/{id}` - Get Rule
#### `GET /api/pricing-rules` - List All
#### `GET /api/pricing-rules/type/{pricingType}` - By Type
#### `GET /api/pricing-rules/type/{pricingType}/active` - Active Rules by Type
#### `PUT /api/pricing-rules/{id}` - Update Rule
#### `DELETE /api/pricing-rules/{id}` - Delete Rule (204)
#### `POST /api/pricing-rules/{id}/deactivate` - Deactivate
#### `POST /api/pricing-rules/{id}/activate` - Activate

### Added endpoints (pricing preview and admin)

Admin routes live under `/api/admin/*`. `AdminRoleFilter` enforces `X-User-Role=ADMIN` on POST, PUT, PATCH and DELETE (403 otherwise).
GET requests are not role-checked by this filter. Responses here are **not** wrapped in the `{success,data}` envelope: they return the DTO or list directly.

#### `POST /api/pricing/preview` - Price preview (customer)

Body (`PreviewRequest`, no validation annotations): `vertical` (String), `supplierOrganizationId` (UUID), `grossAmount` (BigDecimal), `currency` (String),
`promoCode` (String, optional). Response: `{netAmount, discountLines: [{description, amount, fundedBy}], taxAmount}`.

#### Campaigns

#### `POST /api/admin/campaigns` - Create campaign (ADMIN)

Body (`CampaignRequest`): `name` (required), `vertical` (required), `scopeOrgId` (UUID, optional), `discountType` (required, `PERCENTAGE | FIXED`),
`discountValue` (required), `minOrderAmount` (optional, defaults to 0), `startAt` (required), `endAt` (required), `maxUsesGlobal`, `maxUsesPerUser` (optional ints),
`fundedBy` (required, `PLATFORM | PARTNER`), `description` (optional). Admin may only create `PLATFORM`-funded campaigns: `PARTNER` returns a business-rule error
`PARTNER_FUNDING_REQUIRES_CONSENT`. Response: `{id, name, vertical, scopeOrgId, discountType, discountValue, minOrderAmount, startAt, endAt, maxUsesGlobal,
maxUsesPerUser, fundedBy, description, createdAt, updatedAt}`.

#### `GET /api/admin/campaigns` - List campaigns (ADMIN)
#### `GET /api/admin/campaigns/{id}` - Get campaign (ADMIN)
#### `PATCH /api/admin/campaigns/{id}` - Update campaign (ADMIN)

PATCH body (`CampaignUpdateRequest`): `name`, `description`, `endAt`, all optional. Response: campaign.

#### `DELETE /api/admin/campaigns/{id}` - Delete campaign (ADMIN)

204 No Content.

#### Promo codes and tax rates

#### `POST /api/admin/promo-codes` - Create promo codes (ADMIN)

Body (`PromoCodeRequest`): `campaignId` (required UUID), `codes` (required list of `{code (required), maxUsesTotal (optional), validFrom (required), validUntil (required)}`).
Response: list of `{id, campaignId, code, maxUsesTotal, usesCount, validFrom, validUntil}`.

#### `GET /api/admin/campaigns/{campaignId}/promo-codes` - List codes of a campaign (ADMIN)
#### `DELETE /api/admin/promo-codes/{id}` - Delete promo code (ADMIN, 204)

#### `POST /api/admin/tax-rates` - Create tax rate (ADMIN)

Body (`TaxRateRequest`): `vertical` (required), `scopeOrgId` (optional), `taxType` (required), `rate` (required, 0.0..1.0), `inclusive` (required Boolean),
`validFrom` (required). Response: `{id, vertical, scopeOrgId, taxType, rate, inclusive, validFrom}`.

#### `GET /api/admin/tax-rates` - List tax rates (ADMIN)
#### `GET /api/admin/tax-rates/{id}` - Get tax rate (ADMIN)
#### `DELETE /api/admin/tax-rates/{id}` - Delete tax rate (ADMIN, 204)


---

## 7. Payment Service

**Port:** 8087 | **DB:** payment_db

> **Note:** Currently uses mock payment (auto-completes with MOCK transaction ref).

#### `POST /api/payments` - Create Payment

```json
// Request
{
  "bookingId": "booking-uuid",    // required
  "customerId": "customer-uuid",  // required
  "amount": 4500.00,              // required, min 0
  "currency": "TRY",              // required
  "paymentMethod": "CREDIT_CARD"  // optional: CREDIT_CARD, DEBIT_CARD, BANK_TRANSFER, MOCK
}

// Response: 201 Created - auto-completed with MOCK ref
{
  "success": true,
  "data": {
    "id": "uuid",
    "bookingId": "booking-uuid",
    "customerId": "customer-uuid",
    "amount": 4500.00,
    "currency": "TRY",
    "paymentMethod": "CREDIT_CARD",
    "status": "COMPLETED",
    "transactionRef": "MOCK-a1b2c3d4",
    "createdAt": "...",
    "updatedAt": "..."
  }
}
```

#### `GET /api/payments/{id}` - Get Payment
#### `GET /api/payments` - List All
#### `GET /api/payments/booking/{bookingId}` - By Booking
#### `GET /api/payments/customer/{customerId}` - By Customer
#### `POST /api/payments/{id}/refund` - Refund Payment

### Added endpoints (payment intents, partner earnings, admin finance)

Payment-service responses use `ApiResponse<T>`. `X-User-Id` is required (401 `Authentication required`), admin endpoints return 403 `Administrator role required`.

#### `POST /api/payments/orders/{orderId}/intent` - Create payment intent (customer, 201)

No body. `X-User-Id` and `X-User-Role` are passed to the service, which decides ownership. Response `IntentResponse`: `{id, orderId, amount, currency, status, provider, testMode,
failureCode, createdAt, updatedAt}` (`testMode` is true when the provider is `TEST`).

#### `POST /api/payments/intents/{id}/confirm` - Confirm payment intent (customer)

Body `{paymentToken}` (required, non-blank). Response: `IntentResponse`.

Split bill share intent (SPLIT-BILL-CONTRACT.md section 3): only its payer may confirm (others 403). Capture calls package-booking
`POST /internal/orders/{id}/split/shares/{shareId}/paid {intentId, payerId}` instead of the whole-order paid call; the order's escrow
is funded when every share is captured. Errors: 409 `SHARE_ALREADY_PAID` (another payer paid this share), 422 `ORDER_NOT_PAYABLE`.
`POST /api/payments/orders/{orderId}/intent` on a split order is 409 `ORDER_IS_SPLIT`.

#### `POST /internal/payments/orders/{orderId}/share-intents` - Create share intent (package-booking-service only, 201)

Service token, caller `package-booking-service`. Body: `shareId`, `payerId` (UUIDs, required), `amount` (required, positive, 2
decimals), `currency` (required, 3 uppercase letters). Creates a TEST-provider intent bound to (order, share, payer); idempotent per
(share, payer); a new payer cancels other payers' unpaid intents of the share. Response `data`: `{intentId, orderId, shareId, payerId,
amount, currency, status, provider, testMode}`. Errors: 409 `SHARE_ALREADY_PAID`, 409 `SHARE_INTENT_CONFLICT` (other order or other
amount), 422 `ORDER_NOT_PAYABLE` (order not PENDING), `CURRENCY_MISMATCH`, `SHARE_AMOUNT_INVALID` (above the order total), and the
commission/pricing errors of a normal intent.

`offset` (optional, >= 0, 2 decimals; SPLIT-BILL-CONTRACT.md section 7): sum of the amounts of the shares before this one in the
canonical order (createdAt, then id), so the share covers `[offset, offset + amount)` of the order total. A share intent with an offset
is authorized with its exact part of every order item (one provider item per non-zero part) and is later released and refunded per
item on its own provider payment; without an offset the legacy pro rata behaviour applies. On confirm, 422 `SHARE_OFFSET_INVALID`
unless `0 <= offset` and `offset + amount <= order total`.

#### `POST /internal/payments/orders/{orderId}/share-intents/refund` - Refund every share before confirmation (package-booking-service only)

No body. Split expired or cancelled: every captured share intent is refunded in full (provider payment voided, `REFUNDED`), unpaid ones
become `CANCELLED`. Idempotent. Response `data`: list of share intents as above. 422 `SPLIT_ALREADY_FUNDED` once the order is
confirmed: then cancel items through `/internal/escrow-items/{orderItemId}/cancel|refund`, which refunds every payer pro rata to the
captured shares (rounded down to kuruş, remainder to the largest share), one ledger refund group per intent.

#### `GET /api/payments/orders/{orderId}` - Payment state of an order (customer)

Response `data`: `{intent: IntentResponse, items: [{orderItemId, vertical, amount, currency, status, releaseTrigger, heldAt, releasedAt, refundedAt}]}`.

#### `GET /api/partner/organizations/{organizationId}/earnings?from=&to=` - Partner earnings (partner + RESERVATION_READ)

`from`, `to` optional ISO dates. Response `data`: `{currency, totals: {held, released, refunded}, items: [{orderItemId, vertical, gross, commission, partnerNet,
escrowState, heldAt, releasedAt, providerSettledAmount, wayloPayableAmount, withholdingTaxAmount, commissionRate, orderId}]}`. `commissionRate` is the
snapshot at capture. `orderId` (D137) names the booking of the row. `wayloPayableAmount` is 0 for a `REFUNDED` or open-ticket item.

#### `GET /api/partner/organizations/{organizationId}/commission-rates?verticals=` - Commission rates in effect now (partner + FINANCE_READ)

`verticals` optional (`HOTEL,CAR,BUS`, default all). Response `data`: `[{vertical, rate, organizationSpecific, validFrom}]`. A vertical without
a rate and FLIGHT are left out. 403 for another organization.

#### `GET /api/public/commission-rates` - General commission rate per business type and payout days (public, no token)
Returns `{ rates: [{ vertical: HOTEL|CAR|BUS|TOUR, rate }], payoutBusinessDays: number|null }`. Only the general rates, never a rate agreed with one company. A vertical without a rate is left out. `payoutBusinessDays` is null until an admin sets it. Used by `/isletme` at request time.
#### `GET|PUT /api/admin/payout-settings` - "Paid within N business days" (ADMIN)
Body `{ payoutBusinessDays: 1..60 | null }`, null clears it. Out of range gives `PAYOUT_BUSINESS_DAYS_INVALID`.
#### `GET /api/admin/commission-rates` - List commission rates (ADMIN)
#### `POST /api/admin/commission-rates` - Create commission rate (ADMIN)

Body: `vertical` (required, `HOTEL | CAR | FLIGHT | BUS`), `supplierOrganizationId` (UUID, optional, supplier-specific override), `rate` (required, 0..1,
max 1 integer and 4 fraction digits), `validFrom` (optional instant). Response: `{id, vertical, supplierOrganizationId, rate, validFrom, createdBy, createdAt}`.

#### `GET /api/admin/ledger?orderId=` - Order ledger (ADMIN)

`orderId` required. Response `data`: `{orderId, balance, entries: [{entryId, groupId, occurredAt, orderItemId, account, debitAmount, creditAmount, currency,
correlationId, description}]}`.

#### `GET /api/admin/ledger/orders/{idOrCode}` - One order's money (ADMIN)

`idOrCode`: full order id or the 8 character code. 404 `ORDER_NOT_FOUND`, 409 `ORDER_CODE_AMBIGUOUS` (`details.orderIds`). Response `data`:
`{orderId, currency, payments: [{intentId, payerId, split, provider, status, amount, serviceFeeAmount, refundedAmount, currency, createdAt, updatedAt}],
items: [{orderItemId, paymentIntentId, vertical, supplierOrganizationId, gross, charged, commissionRate, commissionAmount, withholdingTaxAmount,
supplierAmount, escrowStatus, settlementReason, heldAt, releasedAt, refundedAt}], totals: {collected, refunded, commission, withholding,
supplierShare, serviceFee, stillHeld, openTicket, supplierSettlement, platformDiscount}, balanced, difference, ledger: [Entry]}`. `balanced`:
collected = sum of the parts (platformDiscount subtracted), `difference` = collected minus that sum. A payment voided before funding (REFUNDED, no
escrow item, no ledger entry) counts as collected and fully refunded (12.13); a payment shows `PARTIALLY_REFUNDED` only when money of that
payment went back, else the state of its own ledger (12.14).

#### `GET /api/admin/supplier-accounts` - Supplier prepaid accounts (ADMIN)

Response: list of `{supplier, currency, balance, updatedAt}`.

#### `POST /api/admin/supplier-accounts/{supplier}/topups` - Top up a supplier account (ADMIN, 201)

Body: `amount` (required, 0.01..10000000.00), `currency` (required, 3 uppercase letters), `reference` (required, max 200), `idempotencyKey` (required, max 150).
Response: the account (`{supplier, currency, balance, updatedAt}`), message `Top-up recorded`.

#### `GET /api/admin/supplier-accounts/{supplier}/ledger?page=&size=` - Supplier ledger (ADMIN)

`page` default 0, `size` default 20. Response `data`: `{items: [{id, entryType, amount, balanceAfter, currency, orderId, orderItemId, reference, createdBy,
createdAt}], total, page, size}`.


---

## 8. CRM Service

**Port:** 8088 | **DB:** crm_db

#### `POST /api/customers` - Create Customer

```json
// Request
{
  "firstName": "Ahmet",                // required
  "lastName": "Yilmaz",               // required
  "email": "ahmet@example.com",       // required, valid email, unique
  "phone": "+905551234567",            // optional
  "passportNumber": "U12345678"        // optional
}

// Response: 201 Created - tier defaults to BRONZE, loyaltyPoints to 0
{
  "success": true,
  "data": {
    "id": "uuid",
    "firstName": "Ahmet",
    "lastName": "Yilmaz",
    "email": "ahmet@example.com",
    "phone": "+905551234567",
    "passportNumber": "U12345678",
    "tier": "BRONZE",
    "loyaltyPoints": 0,
    "active": true,
    "createdAt": "...",
    "updatedAt": "..."
  }
}
```

#### `GET /api/customers/{id}` - Get Customer
#### `GET /api/customers` - List All
#### `GET /api/customers/email/{email}` - By Email
#### `GET /api/customers/tier/{tier}` - By Tier (BRONZE, SILVER, GOLD, PLATINUM)
#### `GET /api/customers/search?q=ahmet` - Search by Name
#### `PUT /api/customers/{id}` - Update Customer
#### `DELETE /api/customers/{id}` - Delete Customer (204)

The old `POST /api/customers/{id}/loyalty-points` was removed (LOYALTY-CONTRACT.md 1): every balance change goes through the
loyalty ledger; admins use `POST /api/customers/{id}/loyalty/adjustments`.

### Loyalty (LOYALTY-CONTRACT.md)

100 puan = 1,00 TL, spent in steps of 100, at most half of the order total, TRY only. Earned after the service is used
(1 point per TL actually paid, `CRM_LOYALTY_POINTS_PER_TRY`).

#### `GET /api/customers/me/loyalty?page=0&size=20` - My points (customer)

Response `data`: `{earningEnabled, points, heldPoints, valueTl, history: [{id, type, points, orderId, orderItemId, note, createdAt}], howItWorks: [text]}`.
`type`: `EARN | HOLD | COMMIT | RELEASE | RETURN | REVERSAL | ADJUST`; `points` is the signed effect on the spendable balance.

#### `GET /api/customers/me/loyalty/quote?total=1000.00&currency=TRY` - What an order may use (customer)

Response `data`: `{balance, maxPoints, maxDiscount, currency}`.

#### `GET /api/customers/{id}/loyalty` - A customer's points (ADMIN)

#### `POST /api/customers/{id}/loyalty/adjustments` - Manual adjustment (ADMIN)

Body `{points: -500, reason: "Hatalı yükleme", requestKey?: "..."}`; `reason` required (400 `LOYALTY_REASON_REQUIRED`), a minus
larger than the balance is 422 `LOYALTY_INSUFFICIENT`; the same `requestKey` is booked once.

#### Internal (`/internal/loyalty/**`, package-booking-service and payment-service only)

`GET quote?customerId&total&currency`, `POST holds {customerId, orderId, points, orderTotal, currency}` (idempotent per order),
`POST orders/{orderId}/commit`, `POST orders/{orderId}/release`, `POST orders/{orderId}/returns {orderItemId, itemPoints,
refundAmount, paidAmount, key}` (floor of the refunded share), `POST items/{orderItemId}/reversal`, `GET orders/{orderId}`.

### Added endpoints (CRM)

#### `GET /api/customers/me` - My customer profile (customer)

`X-User-Id` required. Response `data`: `{id, firstName, lastName, email, loyaltyEnabled, loyaltyPoints, tier}` (`loyaltyPoints` and `tier` are only meaningful
when `loyaltyEnabled` is true). `tier`: `BRONZE | SILVER | GOLD | PLATINUM`.

### Saved travellers "Yolcularım" (SAVED-TRAVELLERS-CONTRACT.md)

Authenticated customers, own data only (`X-User-Id`); another customer's traveller id is 404. At most 20 per customer.
Identity numbers are never logged; the full number is returned only to the owner (it fills forms), UIs show `maskedIdentity`.

Traveller: `{id, firstName, lastName, gender: MALE|FEMALE|null, birthDate: "1990-05-01", nationality: "TR", identityType:
TCKN|PASSPORT|null, identityNumber, maskedIdentity: "*******1234" | "****5678", passportCountry, passportExpiry, lastUsedAt,
createdAt, updatedAt}`.

#### `GET /api/customers/me/travellers` - My travellers (customer)

Sorted by last use (most recent first), then last name and first name.

#### `POST /api/customers/me/travellers` - Add (customer, 201 with the traveller)

Body `{firstName, lastName, gender?, birthDate?, nationality? (default TR), identityType?, identityNumber?, passportCountry?,
passportExpiry?}`. Rules: names `^[\p{L} '\-]+$` up to 80; TCKN 11 digits with the official checksum; passport 5-30 letters
or digits with `passportCountry` (ISO-2) and `passportExpiry`; `birthDate` optional (bus cards have none), in the past when given. Errors: 422 `TRAVELLER_INVALID` with
`field`; 409 `TRAVELLER_LIMIT` ("En fazla 20 yolcu kaydedebilirsiniz."); 409 `TRAVELLER_EXISTS` (same first name, last name
and birth date: "Bu yolcu zaten kayıtlı."). Error body: `{status, error, message, field, path, timestamp}`.

#### `PUT /api/customers/me/travellers/{id}` - Update (customer, same body and rules)

#### `DELETE /api/customers/me/travellers/{id}` - Delete (customer, 204)

#### `POST /api/customers/me/travellers/{id}/used` - Mark used (customer, 204)

Sets `lastUsedAt`; the clients call it after an order (201) with that traveller.


---

## 9. Check-in Service

**Port:** 8089 | **DB:** checkin_db

#### `POST /api/checkins` - Check In

```json
// Request
{
  "bookingId": "booking-uuid",    // required
  "customerId": "customer-uuid",  // required
  "flightId": "flight-uuid",      // required
  "seatNumber": "12A"             // optional
}

// Response: 201 Created - status CHECKED_IN, checkedInAt set
{
  "success": true,
  "data": {
    "id": "uuid",
    "bookingId": "booking-uuid",
    "customerId": "customer-uuid",
    "flightId": "flight-uuid",
    "seatNumber": "12A",
    "boardingPassUrl": null,
    "status": "CHECKED_IN",
    "checkedInAt": "2026-10-11T12:00:00Z",
    "createdAt": "...",
    "updatedAt": "..."
  }
}
```

#### `GET /api/checkins/{id}` - Get Check-in
#### `GET /api/checkins` - List All
#### `GET /api/checkins/booking/{bookingId}` - By Booking
#### `GET /api/checkins/flight/{flightId}` - By Flight
#### `POST /api/checkins/{id}/boarding-pass` - Issue Boarding Pass

```json
// Response - status BOARDING_PASS_ISSUED, boardingPassUrl set
{
  "data": {
    "status": "BOARDING_PASS_ISSUED",
    "boardingPassUrl": "https://waylo.com/boarding-pass/{id}"
  }
}
```

#### `POST /api/checkins/{id}/cancel` - Cancel Check-in

### Added endpoints (order-item check-in)

Check-in is per flight order item (QR/PNR flow). The older booking-based endpoints above remain.

#### `POST /api/checkins/order-items/{orderItemId}` - Check in (customer)

No body. `X-User-Id` required; only the item's owner can check in. Response `data` (`OrderCheckinResponse`): `{id, orderItemId, orderId, customerId, pnr,
passengerName, flightNumber, departureAt, seatNumber, status, checkedInAt}`, message `Checked in`.

#### `GET /api/checkins/me` - My check-ins (customer)

Response: list of `OrderCheckinResponse`.

#### `GET /api/admin/checkins?page=&size=` - All check-ins (ADMIN)

`page` default 0, `size` default 20. Response `data`: `{items: [OrderCheckinResponse], page, size, total}`. 403 `FORBIDDEN` for non-ADMIN.


---

## 10. Notification Service

**Port:** 8090 | **DB:** notification_db

> **Note:** Currently uses mock notification (auto-marks as SENT).

#### `POST /api/notifications` - Send Notification

```json
// Request
{
  "customerId": "customer-uuid",   // required
  "bookingId": "booking-uuid",     // optional
  "type": "EMAIL",                 // required: EMAIL, SMS, PUSH
  "recipient": "ahmet@example.com",// required
  "subject": "Booking Confirmed",  // optional
  "body": "Your booking has been confirmed." // required
}

// Response: 201 Created - status SENT, sentAt set
```

#### `GET /api/notifications/{id}` - Get Notification
#### `GET /api/notifications` - List All
#### `GET /api/notifications/customer/{customerId}` - By Customer
#### `GET /api/notifications/booking/{bookingId}` - By Booking
#### `POST /api/notifications/{id}/retry` - Retry Failed Notification

### Added endpoints (notifications and push devices)

#### `GET /api/notifications/me` - My notifications (customer)

`X-User-Id` required. Response: list of `{id, customerId, bookingId, type, recipient, subject, body, status, retryCount, sentAt, createdAt, updatedAt}`. Since 31.12 (PERSONA-FIXES 9.7) one entry per event: rows with the same `bookingId` and `subject` on different channels (EMAIL, PUSH, SMS) created within 2 minutes of each other come back once, the PUSH row preferred; two events with the same subject (two cancellations) stay two entries; rows without `bookingId` are all returned.

#### `POST /api/me/devices` - Register a push device (customer)

Body: `token` (required, max 512), `platform` (required, `ios | android | web`). Response `data`: `{token, platform, createdAt}`, message `Device registered`.

#### `GET /api/me/devices` - List my devices (customer)

Response: list of `{token, platform, createdAt}`.

#### `DELETE /api/me/devices/{token}` - Unregister a device (customer)

204 No Content.


---

## 11. Saga Orchestrator

**Port:** 8091 | **DB:** saga_db

> **RETIRED.** `package-booking-saga-orchestrator` is out of the runtime path (see `SAGA-DECISION.md`). It sits behind the `legacy-saga` compose profile and
> is not started by `docker compose up` or `scripts/dev-up.sh`. The gateway route `/api/sagas/**` is kept, so these calls return **503** while the service is off.
> Nothing calls it: customer orders use synchronous orchestration in package-booking-service (`/api/orders/**`). The endpoints below are kept for
> reference and apply only if the service is re-enabled (`docker compose --profile legacy-saga up -d --no-deps package-booking-saga-orchestrator`).

#### `POST /api/sagas` - Start Saga

```json
// Request
{
  "bookingId": "booking-uuid",              // required, unique per saga
  "customerId": "customer-uuid",            // required
  "flightId": "flight-uuid",               // optional - adds RESERVE_FLIGHT step
  "hotelReservationId": "hotel-res-uuid",   // optional - adds RESERVE_HOTEL step
  "vehicleReservationId": "vehicle-uuid"    // optional - adds RESERVE_CAR step
}

// Response: 201 Created - Dynamically creates steps based on provided IDs
{
  "success": true,
  "data": {
    "id": "uuid",
    "bookingId": "booking-uuid",
    "customerId": "customer-uuid",
    "status": "STARTED",
    "currentStep": "RESERVE_FLIGHT",
    "failureReason": null,
    "steps": [
      { "id": "uuid", "stepType": "RESERVE_FLIGHT", "status": "PENDING", "stepOrder": 0 },
      { "id": "uuid", "stepType": "RESERVE_HOTEL", "status": "PENDING", "stepOrder": 1 },
      { "id": "uuid", "stepType": "RESERVE_CAR", "status": "PENDING", "stepOrder": 2 },
      { "id": "uuid", "stepType": "PROCESS_PAYMENT", "status": "PENDING", "stepOrder": 3 },
      { "id": "uuid", "stepType": "CONFIRM_BOOKING", "status": "PENDING", "stepOrder": 4 }
    ],
    "createdAt": "...",
    "updatedAt": "..."
  }
}
```

#### `GET /api/sagas/{id}` - Get Saga Instance
#### `GET /api/sagas` - List All
#### `GET /api/sagas/booking/{bookingId}` - By Booking ID
#### `GET /api/sagas/status/{status}` - By Status
#### `POST /api/sagas/{id}/compensate` - Trigger Compensation

---

## 12. Traffic Simulator

**Port:** 8095 | No database (in-memory)

> Load testing tool for the Waylo platform.

#### `POST /api/simulations` - Start Simulation

```json
// Request
{
  "scenarioType": "FULL_FLOW",     // required: FLIGHT_SEARCH, HOTEL_SEARCH, CAR_SEARCH, PACKAGE_BOOKING, FULL_FLOW, MIXED
  "concurrentUsers": 50,            // required, min 1
  "durationSeconds": 300,           // required, min 1
  "rampUpSeconds": 30,              // optional, min 0
  "targetBaseUrl": "http://localhost:8080" // optional, defaults to gateway
}

// Response: 201 Created
{
  "success": true,
  "data": {
    "simulationId": "a1b2c3d4",
    "scenarioType": "FULL_FLOW",
    "status": "RUNNING",
    "concurrentUsers": 50,
    "durationSeconds": 300,
    "totalRequests": 0,
    "successfulRequests": 0,
    "failedRequests": 0,
    "avgResponseTimeMs": 0.0,
    "p95ResponseTimeMs": 0.0,
    "p99ResponseTimeMs": 0.0,
    "requestsPerSecond": 0.0,
    "startedAt": "...",
    "completedAt": null
  }
}
```

#### `GET /api/simulations/{simulationId}` - Get Status
#### `GET /api/simulations` - List All
#### `POST /api/simulations/{simulationId}/cancel` - Cancel Simulation

---

## 13. Auth Service and Account

**Port:** 8081 | **DB:** auth_db | Gateway route: `/api/auth/**`, `/api/organizations/**`, `/api/me/**`, `/api/admin/**`

> Auth levels used below: **public** (no token), **customer** (any authenticated user, `X-User-Id` set by the gateway from the JWT),
> **partner + permission** (authenticated and holding a permission on the organization), **ADMIN** (`X-User-Role=ADMIN`).
> Auth-service responses use `{success, message, data, code}` (`code` only on some errors; null fields are omitted).
> Paged admin lists use `{success, message, data: [...], total}`.

### Public auth endpoints (`/api/auth/*`)

All of `/api/auth/*` is public at the gateway (rate limits are listed under "Other changes").

#### `POST /api/auth/register` - Register (public)

| Field | Type | Validation |
|-------|------|-----------|
| `firstName` | String | required |
| `lastName` | String | required |
| `email` | String | required, valid e-mail |
| `password` | String | required, `@StrongPassword` (checked together with the e-mail) |

Response `data`: `{email, emailVerified}`. Errors: 400 validation or `success=false`, 409 duplicate registration.

#### `POST /api/auth/login` - Login (public)

Body: `email` (required, e-mail), `password` (required). Response `data` (`AuthResponse`): `{token, refreshToken, userId, email,
firstName, lastName, role, emailVerified}`. Errors: 401 bad credentials, 403 e-mail not verified (`code` = `EMAIL_NOT_VERIFIED`),
429 account locked.

#### `GET /api/auth/verify?token=` - Verify e-mail (public)

Query `token` (required). 200 on success, 400 on invalid or expired token. `data` is empty.

#### `POST /api/auth/resend-verification?email=` - Resend verification mail (public)

Query `email` (required). Always 200 with an `ApiResponse` (`data` empty).

#### `POST /api/auth/forgot-password` - Request password reset (public)

Body `{email}` (required, valid e-mail). Always 200.

#### `POST /api/auth/reset-password` - Reset password (public)

Body `{token, newPassword}`: `token` required, `newPassword` required and `@StrongPassword`. 400 on invalid token or weak password.

#### `POST /api/auth/refresh` - Refresh tokens (public)

Body `{"refreshToken": "..."}` (a plain map, not a validated DTO). Response `data`: `AuthResponse` (same as login).
Errors: 401 when the body or token is missing or invalid, 403 when the e-mail is no longer verified.

#### `POST /api/auth/logout` - Logout (public)

Body `{"refreshToken": "..."}` optional. If the gateway supplied `X-User-Id`, that user's refresh tokens are revoked,
otherwise the given refresh token is revoked. Always 200.

#### `GET /api/auth/health` - Health (public)

Plain text `Auth service is running` (not enveloped).

### Account (`/api/me`, customer)

All require a valid JWT (401 otherwise). Bodies are validated, errors are 400.

#### `GET /api/me` - Get my profile (customer)

Response `data`: `{id, email, firstName, lastName, role, emailVerified, createdAt}`.

#### `PATCH /api/me` - Update my profile (customer)

Body `{firstName, lastName}`, both required, max 100 chars each. Response: updated profile (same fields as `GET /api/me`).

#### `POST /api/me/password` - Change password (customer)

Body `{currentPassword, newPassword}`: both required, `newPassword` `@StrongPassword`. Response `data`: `AuthResponse` (new tokens).

#### `POST /api/me/email` - Request e-mail change (customer)

Body `{newEmail, currentPassword}`: `newEmail` required, valid e-mail, max 255; `currentPassword` required. Returns **202**; a
verification link is mailed to the new address and the change applies only once the link is confirmed.

#### `DELETE /api/me` - Delete my account (customer)

Body `{"password": "..."}` (required). 204 No Content (see "Other changes").

#### `GET /api/me/memberships` - My organization memberships (customer)

Response `data`: list of `{membershipId, organizationId, organizationName, organizationStatus, organizationBusinessType,
organizationLegalType, status, roles: [RoleGrantResponse]}`.

### Organizations and role grants

#### `POST /api/organizations` - Create organization (customer)

Body: `name` (required, max 255), `businessType` (required, `HOTEL | CAR_RENTAL | BUS`), `legalType` (required, `COMPANY | INDIVIDUAL`).
Returns **201**, `data`: `{id, name, status, businessType, legalType}`.

#### `GET /api/organizations/{organizationId}/members` - List members (partner)

Caller must hold one of the member-viewing roles in the organization (403 otherwise). Response `data`: list of
`{userId, email, name, role, scopeType, scopeId, grantId, createdAt}`.

#### `POST /api/organizations/{organizationId}/role-grants` - Grant a role (partner)

Body: `email` (required, valid), `role` (required, `ORGANIZATION_OWNER | HOTEL_OWNER | HOTEL_MANAGER | HOTEL_STAFF`), `hotelId` (required UUID).
Returns **201**, `data`: `{grantId, userId, role, scopeType, scopeId}`.

#### `DELETE /api/organizations/{organizationId}/role-grants/{grantId}` - Revoke a role (partner)

204 No Content.

### Admin (ADMIN only, 403 otherwise)

#### `POST /api/admin/organizations/{id}/approve` - Approve organization (ADMIN)

No body. `data` empty.

#### `POST /api/admin/organizations/{id}/suspend` - Suspend organization (ADMIN)

Body `{reason}` (required, max 500). `data` empty. The reason is stored (`statusReason`, `statusChangedBy`, `statusChangedAt`) and shown to the partner.

#### `POST /api/admin/organizations/{id}/return` - Return an application (ADMIN)

Body `{reason}` 3..500 characters (400 otherwise). Only for a PENDING organization with `submittedAt` (409 otherwise): clears `submittedAt`, stores the reason, admin and time. `data`: the organization. The applicant sees the reason in `GET /api/me/memberships` (`statusReason`) and can submit again.

#### `GET /api/admin/users/by-ids?ids=a,b` - Users by id (ADMIN)

At most 100 ids (400 otherwise), unknown ids left out. `data`: `[{id, email, fullName, role, verified, deletedAt}]`.

#### `POST /api/admin/users/{id}/role` - Change a user's platform role (ADMIN)

Body `{role}` (required, `USER | ADMIN`). Response `data`: `{id, email, fullName, role, verified, deletedAt}`.

`GET /api/admin/organizations` and `GET /api/admin/users` are described under "Other changes (2026-10-24)".

---

## 14. Bus Service

**Port:** 8096 | **DB:** bus_db | Contract: `BUS-CONTRACT.md`

> Responses use `ApiResponse<T>`: `{success, data, message, timestamp}`. Times are Europe/Istanbul local time.
> Ticket sales are gated by `BUS_SALES_ENABLED` (default false): while false, trip search returns an empty list and the seat map 404s.

| Group | Auth | Description |
|-------|------|-------------|
| Catalogue | public | terminals, sales status, trip search, seat map (GET only) |
| Customer | customer | own bookings |
| Partner | partner + `BUS_MANAGE` on a BUS organization | buses, trips, documents |
| Admin | ADMIN | terminals, documents review, all buses |
| Internal | `X-Service-Token` | hold lifecycle, see "Service-to-service endpoints" |

### Public catalogue

#### `GET /api/bus-sales-status` - Are bus sales enabled (public)

Response `data`: a `Map<String, Boolean>` of sales flags.

#### `GET /api/bus-terminals?q=&limit=` - List terminals (public)

Without `q` returns all active terminals (ordered by city, name), unchanged. With `q` (typeahead): terminals whose city or
name match the text ignoring case, Turkish letters and diacritics (`İst` finds `İstanbul`, `esenboga` finds `Esenboğa`),
ranked exact, prefix, word prefix, contains (3+ chars), ties by city then name. `limit` applies only with `q`: default 20,
clamped to 1..50. Empty list while bus sales are closed. Clients build the city list from the distinct terminal cities.

Response `data`: `[{id, city, name, active}]`.

#### `GET /api/bus-trips?fromCity=&toCity=&date=` - Search trips (public)

All three required; `date` is ISO date. Response `data`: list of `TripOffer`: `{tripId, organizationId, companyName, code, fromSeq, toSeq,
fromTerminalId, toTerminalId, fromCity, toCity, departureAt, arrivalAt, price, currency, availableSeats, busBrand, busModel, layout,
fromTerminalName, toTerminalName, stops}`. `stops` lists every stop of the trip in order (the passenger's part is `fromSeq..toSeq`):
`{seq, city, terminalName, arrivalAt, departureAt}` in the same local time format as `departureAt`; `arrivalAt` is null at the first
stop and `departureAt` at the last.

#### `GET /api/bus-trips/calendar?fromCity=&toCity=&start=&days=` - Low-fare date strip (public)

`fromCity`/`toCity` matched like `GET /api/bus-trips`; blank gives 400 `INVALID_CITY`. `start` ISO date required, `days`
1..31 (default 7); missing `start`, `start` before today (Europe/Istanbul) or a bad `days` gives 400 `INVALID_DATE_RANGE`.
Response `data`: one entry per day of `[start, start + days)` in date order: `[{date, minPrice, currency, trips}]`.
Computed from the same offers as the day search (grouped by the boarding stop's local date): `minPrice` is the lowest
`price` among that day's offers with `availableSeats > 0`, `trips` counts them. A day without such an offer, and every
day while bus sales are disabled, is `{date, minPrice: null, currency: null, trips: 0}`.

#### `GET /api/bus-trips/{id}/seats?fromSeq=&toSeq=` - Seat map (public)

`fromSeq`, `toSeq` required ints (stop sequence numbers). Response `data`: `{tripId, layout, rowCount, fromSeq, toSeq,
seats: [{seatNo, available, occupantGender}]}`. 404 when sales are disabled or the trip is unknown.

### Customer

#### `GET /api/bus-bookings/me` - My bus bookings (customer)

Response `data`: list of `BookingResponse`: `{id, organizationId, customerId, tripId, fromSeq, toSeq, currency, totalAmount, status,
holdExpiresAt, boardingAt, tickets: [{id, seatNo, passengerName, gender, price, status, identityType, identityNumber, nationality}], createdAt}`.
Customer views mask the identity: `identityNumber` is `*******1234` (TCKN) or `****5678` (passport), `nationality` is the ISO code (null for TCKN).
Tickets created before identities existed have all three fields null.

#### `GET /api/bus-bookings/{id}` - Get bus booking (customer / ADMIN)

Customers see their own bookings only (403 or 404 otherwise); `X-User-Role=ADMIN` may read any, with the full `identityNumber`. Response: `BookingResponse`.

Bus orders are created through `POST /api/orders/bus` (see Package Booking, section 5a).

### Partner (`/api/bus-partner/organizations/{orgId}`, `BUS_MANAGE`)

The caller needs `BUS_MANAGE` on the organization (ORGANIZATION_OWNER of a BUS org). 403 when denied, 503 when auth-service is unreachable.

#### `GET /api/bus-partner/organizations/{orgId}/terminals` - List active terminals (partner)

Response: `[TerminalResponse]` (`{id, city, name, active}`).

#### `GET /api/bus-partner/organizations/{orgId}/buses` - List buses (partner)
#### `POST /api/bus-partner/organizations/{orgId}/buses` - Create bus (partner, 201)
#### `PUT /api/bus-partner/organizations/{orgId}/buses/{id}` - Update bus (partner)

Body (`BusRequest`): `plateNumber` (required, max 20), `brand` (required, max 100), `model` (required, max 100), `year` (int, 1980..2100),
`layout` (required, `TWO_PLUS_TWO | TWO_PLUS_ONE`), `rowCount` (int, 5..20), `active` (Boolean, optional).
Response `BusResponse`: `{id, organizationId, plateNumber, brand, model, year, layout, rowCount, seatCount, active, sellable,
missingDocuments, createdAt, updatedAt}`. Errors: 409 duplicate plate or `BUS_HAS_TRIPS` (seat plan cannot change while published trips exist).

#### `POST /api/bus-partner/organizations/{orgId}/buses/{id}/deactivate` - Deactivate bus (partner)
#### `POST /api/bus-partner/organizations/{orgId}/buses/{id}/activate` - Activate bus (partner)

No body. Response: `BusResponse`.

#### `GET /api/bus-partner/organizations/{orgId}/trips` - List trips (partner, one page)

Query: `from`, `to` (Istanbul days, `to` inclusive; default today and the next 13 days, at most one year), `status`, `fromCity`, `toCity` (the line: city of the first and the last stop), `order=asc|desc`, `page`, `size` (default 50, at most 100). Response `{items: TripResponse[], page, size, total}`. `ids=<id>&ids=<id>` (at most 100) returns those trips of the company instead. One query each for the page, buses, stops, terminals, fares, taken seats and seat blocks.

#### `GET /api/bus-partner/organizations/{orgId}/trips/lines` - Lines of the company (partner)

`[{fromCity, toCity}]` of the trips of the last 90 days and the future, for the list filter.
#### `POST /api/bus-partner/organizations/{orgId}/trips` - Create trip (partner, 201)

Body (`TripRequest`): `busId` (required UUID), `code` (required, max 40), `currency` (required, 3 uppercase letters),
`stops` (required, 2..20 items of `{terminalId, arrivalAt, departureAt}`, all required), `fares` (required, 1..200 items of
`{fromSeq (>=0), toSeq (>=1), price (>=0.01)}`). Response `TripResponse`: `{id, organizationId, busId, code, status, currency,
stops: [{seq, terminalId, city, terminalName, arrivalAt, departureAt}], fares: [{fromSeq, toSeq, price}], soldSeats, seatCount}`.

#### `POST /api/bus-partner/organizations/{orgId}/trips/{id}/cancel` - Cancel trip (partner)

No body. Response `TripResponse`.

#### `GET /api/bus-partner/organizations/{orgId}/trips/{tripId}/seat-plan?fromSeq=&toSeq=` - Seat plan (partner)

DECISIONS-3112 3.3, "Koltuk planı". No segment = the whole route. Response `SeatPlan {tripId, code, tripStatus, departureAt,
layout, rowCount, fromSeq, toSeq, stops[] {seq, city, terminalName, departureAt}, seats[] {seatNo, state FREE|WAYLO_SOLD|HELD|COMPANY_SOLD,
gender, blockId (COMPANY_SOLD only), neighbourFree}, blocks[] SeatBlock}`. Waylo tickets show no name or identity here.

#### `POST /api/bus-partner/organizations/{orgId}/trips/{tripId}/seat-blocks` - Mark seats sold by the company (partner, 201)

DECISIONS-3112 3.2. Body `{fromSeq, toSeq, seats[1..60] {seatNo, gender FEMALE|MALE|null}, name (max 150), note (max 300)}`.
Takes the same trip row lock as a customer hold: of two parallel attempts on one seat exactly one wins. A block takes the seat on
the segment like a ticket; customers see it as taken and counts follow. `gender` is required when the neighbour seat is free on
the segment and not in the same request. Response `SeatBlock[] {id, seatNo, fromSeq, toSeq, gender, name, note, createdAt}`.
Errors: 409 `SEAT_TAKEN`; 422 `SEAT_BLOCK_GENDER_REQUIRED`, `INVALID_SEGMENT`, `INVALID_SEAT`, `DUPLICATE_SEAT`, `TRIP_DEPARTED`,
`TRIP_NOT_AVAILABLE`; 404 for another company's trip. Blocks belong to one trip, a schedule never copies them.

#### `DELETE /api/bus-partner/organizations/{orgId}/trips/{tripId}/seat-blocks/{blockId}` - Take a company sale back (partner)

Releases the block (idempotent), the seat is free again. Response `SeatBlock`.
The trip manifest lists active blocks as rows with `companySale: true` ("Firma satışı"; bookingId, identity and price null)
and every ticket row gains `age` (on the boarding day, null on old tickets), `guardianName`, `guardianPhone` (DECISIONS-3112 3.1).

#### `GET /api/bus-partner/organizations/{orgId}/documents` - List documents (partner)
#### `POST /api/bus-partner/organizations/{orgId}/documents` - Upload document (partner, 201)

`multipart/form-data`: `file` (required), `type` (required, `TRANSPORT_AUTHORIZATION | TAX_CERTIFICATE | VEHICLE_REGISTRATION |
VEHICLE_CARD | TRAFFIC_INSURANCE | SEAT_ACCIDENT_INSURANCE`), `documentNumber` (required), `validUntil` (ISO date, required for types where the contract
demands an expiry), `busId` (UUID, for bus-level types). Response `DocumentResponse`: `{id, organizationId, busId, type, documentNumber,
validUntil, status, rejectReason, reviewedBy, reviewedAt, fileName, contentType, sizeBytes, uploadedBy, createdAt, updatedAt}`.

#### `GET /api/bus-partner/organizations/{orgId}/documents/{id}/file` - Download document file (partner)

Binary body with the stored content type.

#### `GET /api/bus-partner/organizations/{orgId}/bookings` - List bookings of the organization (partner)

Response: list of `BookingResponse`. This is the partner manifest: tickets carry the full `identityType`, `identityNumber` and `nationality`
required for U-ETDS reporting (the web partner panel offers a "U-ETDS CSV" download built from it).

#### `GET /api/bus-partner/organizations/{orgId}/status` - Sellability status (partner)

Response `data`: `{sellable, missingOrgDocuments, salesEnabled}`.

#### Boarding (BUS-BOARDING-CONTRACT.md, D126; BUS_MANAGE or RESERVATION_REDEEM)

- `GET /api/bus-partner/organizations/{orgId}/boarding/trips`: `[{tripId, code, departureAt, route, passengers, boarded}]`, published trips from 6 hours ago to 36 hours ahead.
- `GET /api/bus-partner/organizations/{orgId}/trips/{tripId}/boarding`: `{tripId, code, departureAt, tripStatus, passengers, boarded, rows[{ticketId, bookingId, seatNo, passengerName, boardingStop, alightingStop, boardingAt, boardedAt, open}]}`. Only CONFIRMED tickets, no identity or contact data.
- `PUT /api/bus-partner/organizations/{orgId}/tickets/{ticketId}/boarding` body `{boarded}`: the row. `PUT .../bookings/{bookingId}/boarding` body `{boarded}` ("Hepsi bindi"): the booking's rows. Idempotent; 409 `BOARDING_CLOSED` 30 minutes after the passenger's boarding stop departed.
- Internal `POST /internal/bus-bookings/{bookingId}/arrived` body `{userId}` (package-booking-service only): ticks a booking of one passenger, answers `{bookingId, tripId, passengers, boarded}`. The voucher redeem answer of a BUS item carries it as `bus {bookingId, tripId, passengers, boarded, recorded}`; `recorded=false` when bus-service could not be told, the redeem stands. Information only, no effect on money.

### Admin (ADMIN)

#### `GET /api/admin/bus-documents?status=` - List documents (ADMIN)

`status` optional (`DocumentStatus`). Response: list of `{document: DocumentResponse, organizationName, busLabel}`.

#### `GET /api/admin/bus-documents/{id}/file` - Download document file (ADMIN)
#### `POST /api/admin/bus-documents/{id}/approve` - Approve document (ADMIN)
#### `POST /api/admin/bus-documents/{id}/reject` - Reject document (ADMIN)

Reject body `{reason}` (required, max 500). Approve and reject return `DocumentResponse`. Reject also takes back an APPROVED document: trips that needed it leave search and holds at once, sold tickets stay.

#### `GET /api/admin/bus-documents/number-usage?number=` - Tax number usage (ADMIN)

Same as the car service: `[{organizationId, organizationName}]`; TAX_CERTIFICATE uploads need a valid VKN or T.C. kimlik number (400 `INVALID_TAX_NUMBER`).

#### `GET /api/admin/bus-vehicles` - List all buses (ADMIN)

Response: list of `{bus: BusResponse, organizationName}`.

#### `GET /api/admin/bus-terminals` - List all terminals (ADMIN)
#### `POST /api/admin/bus-terminals` - Create terminal (ADMIN, 201)
#### `PUT /api/admin/bus-terminals/{id}` - Update terminal (ADMIN)

Body (`TerminalRequest`): `city` (required, max 100), `name` (required, max 150), `active` (Boolean, optional). Response: `TerminalResponse`. Province names in `city` are stored in Turkish spelling ("Istanbul" is saved as "İstanbul").

---

## 16. Added 2026-11-24

Full rules: `HOTEL-PUBLICATION-CONTRACT.md` (hotel publication) and `PAYOUT-CONTRACT.md` (payouts). Error bodies use the
usual `{status, error, message, path, timestamp}` envelope with the machine code in `error`; some carry `details`.

### 16.1 Hotel publication (hotel-service)

A hotel is `DRAFT -> SUBMITTED -> APPROVED -> PUBLISHED` (plus `REJECTED`, `SUSPENDED`, `ARCHIVED`). Only PUBLISHED,
active hotels of ACTIVE organizations are public: list, search, detail, availability, anonymous child reads
(room types, rate plans, rates, reviews) and new quotes/holds. Anything else is 404 for the public, and a quote on it is
**422 `HOTEL_NOT_BOOKABLE`**. Hotels that existed before V10 were backfilled as PUBLISHED.

Partner (permission `HOTEL_MANAGE` on the hotel; `HOTEL_STAFF` cannot):

| Method | Path | Body / notes |
|---|---|---|
| POST | `/api/hotels/{hotelId}/publication-requests` | `{note?, revisionId?, expectedVersion?}`. 201 `{id, status: SUBMITTED, hotelPublicationStatus, version}`. 409 `ORGANIZATION_NOT_ACTIVE`, `HOTEL_INCOMPLETE` (details.missing lists DESCRIPTION / PHOTOS (fewer than 3 not rejected photos, D137) / ROOM_TYPE / RATE_PLAN / INVENTORY), `REQUEST_ALREADY_OPEN`, `INVALID_STATE_TRANSITION` |
| GET | `/api/hotels/{hotelId}/publication-requests` | history, newest first, with decisions (reason, decision; never the admin's id) |
| POST | `/api/hotels/{hotelId}/publication-requests/{requestId}/withdraw` | 200, request `WITHDRAWN` |
| GET | `/api/hotels/{hotelId}/content` | live content + working revision + versions |
| PATCH | `/api/hotels/{hotelId}/content` | `{expectedVersion, content:{...}}`; edits of a PUBLISHED hotel go to a revision that needs review. 409 `VERSION_CONFLICT`, `HOTEL_LOCKED_FOR_REVIEW` |
| DELETE | `/api/hotels/{hotelId}/content/revision` | discard a DRAFT revision, 204 |
| POST | `/api/hotels/{hotelId}/archive` | `{reason}` (DRAFT or REJECTED hotels only) |

Admin (`ADMIN` role; an admin who is a member of the hotel's organization gets 403 `SELF_REVIEW_NOT_ALLOWED`):

| Method | Path | Body / notes |
|---|---|---|
| GET | `/api/admin/hotel-publications?status=&kind=&page=&size=` | `{items, page, size, total}` |
| GET | `/api/admin/hotel-publications/{requestId}` | request fields + `hotel`, `revision`, `diff[{field,from,to}]`, `decisions[]` |
| POST | `/api/admin/hotel-publications/{requestId}/decisions` | `{decision: APPROVE \| REJECT \| APPROVE_AND_PUBLISH, reason?, expectedVersion}`; reason (>= 5 chars) required for REJECT |
| POST | `/api/admin/hotels/{hotelId}/publication-status` | `{decision: PUBLISH \| SUSPEND \| REINSTATE \| ARCHIVE, reason}`; reason required except PUBLISH |

Every transition writes an append-only row in `hotel_publication_decisions`.

### 16.2 Stay check-out (package-booking-service)

`POST /api/partner/organizations/{organizationId}/order-items/{orderItemId}/check-out` (partner, same permission as
voucher redeem). Body `{expectedVersion, checkedOutAt?}` (`checkedOutAt` defaults to now, not in the future, not before
the redemption). Allowed only from voucher `REDEEMED`; repeating it returns 200 with the same `checkedOutAt`.
Response `{orderItemId, voucherStatus, checkedOutAt, version}`. 409 `INVALID_STATE_TRANSITION` (ACTIVE, NO_SHOW, VOID),
409 `VERSION_CONFLICT`. Partner order items expose `checkedOutAt`.

**Reviews now need a recorded check-out:** `POST /api/me/hotel-reviews` returns 422 `REVIEW_NOT_CHECKED_OUT` for a
redeemed stay without check-out (other reasons: `REVIEW_NOT_CHECKED_IN`, `REVIEW_CANCELLED_OR_NO_SHOW`,
`REVIEW_ORDER_NOT_CONFIRMED`; 403 `ORG_MEMBER_CANNOT_REVIEW`).

### 16.3 Partner payouts (payment-service)

No money moves through Waylo here: an admin pays by bank transfer and records the reference. Payable balance =
released escrow (net of commission, past the holdback) + payout ledger deltas; held escrow is shown as an estimate only.
Lists return `{items, page, size, total}`. IBANs are always masked except in the audited admin reveal.

Partner (balance and lists: `RESERVATION_READ`; writes: organization owner, else 403 `NOT_OWNER`):

| Method | Path | Body / notes |
|---|---|---|
| GET | `/api/partner/organizations/{organizationId}/payouts/balance` | per currency: payable, held estimate, reserved, paid, owed, minimum, `canRequest`, `blockedReason` |
| GET | `/api/partner/organizations/{organizationId}/payouts?status=&page=&size=` | history |
| GET | `/api/partner/organizations/{organizationId}/payouts/{payoutId}` | 404 if not this organization's |
| POST | `/api/partner/organizations/{organizationId}/payouts` | header `Idempotency-Key`; `{currency, amount}`. 201 first use, 200 replay, 409 `IDEMPOTENCY_KEY_REUSED` (other body), `BELOW_MINIMUM`, `INSUFFICIENT_PAYABLE_BALANCE`, `NEGATIVE_BALANCE`, `OPEN_PAYOUT`, bank account missing/unverified |
| POST | `/api/partner/organizations/{organizationId}/payouts/{payoutId}/cancel` | only REQUESTED |
| GET / PUT / DELETE | `/api/partner/organizations/{organizationId}/bank-account` | GET without an active account: 200 with `data: null` (D137, was 404); same for `GET .../payout-profile` without a profile. PUT `{accountHolderName, iban}` (TR IBAN, mod-97 checked); a change resets verification; 409 `IBAN_ALREADY_IN_USE` |

Admin (`ADMIN`):

| Method | Path | Body / notes |
|---|---|---|
| GET | `/api/admin/payouts?status=&organizationId=&currency=&page=&size=` | `status` accepts a comma list |
| GET | `/api/admin/payouts/{id}` | detail with events and masked IBAN |
| GET | `/api/admin/payouts/{id}/bank-details` | full IBAN, audited, `Cache-Control: no-store` |
| POST | `/api/admin/payouts/{id}/approve`, `/processing` | `{expectedVersion?}` |
| POST | `/api/admin/payouts/{id}/paid` | `{reference (unique), paidAt? (not future), expectedVersion?}` |
| POST | `/api/admin/payouts/{id}/failed`, `/cancel` | `{reason, expectedVersion?}`; reserved money returns to the balance |
| GET | `/api/admin/bank-accounts?status=PENDING_VERIFICATION` | verification queue (masked) |
| POST | `/api/admin/bank-accounts/{id}/verify`, `/reject` | reject needs `{reason}`; an admin cannot verify an account they changed. reject also takes back a VERIFIED account (409 `BANK_ACCOUNT_IN_USE` while a payout to it is REQUESTED, APPROVED or PROCESSING); `POST /api/admin/payout-profiles/{id}/reject` also takes back an ACTIVE profile and suspends its payout account |
| GET | `/api/admin/organizations/{organizationId}/payout-balance` | partner balance + `adjustmentsNet`, `reconciles` |
| POST | `/api/admin/organizations/{organizationId}/payout-adjustments` | `{currency, amount, direction: DEBIT \| CREDIT, reason, orderItemId?, idempotencyKey}` (e.g. chargeback after release) |

Status flow `REQUESTED -> APPROVED -> PROCESSING -> PAID | FAILED`, `CANCELLED` from REQUESTED/APPROVED. Every
transition writes append-only payout ledger and event rows; `PAYOUT_PAID` / `PAYOUT_FAILED` e-mail the partner.

### 16.4 Kafka dead-letter admin (crm, notification, flight-seat-inventory)

Consumers retry 3 times (1s, 2s, 4s), then publish the record to `<topic>.DLT` (original key, value and headers plus
exception/offset headers); deserialization and validation errors skip the retries.

- `GET /api/admin/kafka-dlt?service={crm-service|notification-service|flight-seat-inventory-service}&topic=&limit=`
  (ADMIN): bounded peek, payload truncated to 300 chars, e-mails masked.
- `POST /api/admin/kafka-dlt/replay?service=...` `{topic, partition, offset}` (ADMIN): republishes one record to its
  original topic; consumer idempotency (`processed_events`) makes a replay safe.

The gateway picks the service by the `service` query parameter. CLI fallback: `scripts/kafka-dlt.py`.

### 16.5 Hotel photos (hotel-service, contract section 5)

Partner (`HOTEL_MANAGE` on the hotel):

| Method | Path | Body / notes |
|---|---|---|
| POST | `/api/hotels/{id}/media` | multipart `file` + optional `caption`, `rightsSource` (`OWNED`, `LICENSED`, `PARTNER_ATTESTED`), `rightsNote`. JPEG/PNG/WebP by magic bytes, max 5 MB, min 800x600, max 20 per hotel; EXIF/XMP/IPTC stripped. 201 `MediaView`. Errors: 400 `EMPTY_FILE`, `IMAGE_TOO_SMALL`, `IMAGE_TOO_LARGE`, `CORRUPT_IMAGE`; 413 `FILE_TOO_LARGE`; 415 `UNSUPPORTED_FILE_TYPE`; 409 `MEDIA_LIMIT_REACHED`, `HOTEL_NOT_OWNED` |
| GET | `/api/hotels/{id}/media/mine` | all own photos with `reviewStatus` (PENDING/APPROVED/REJECTED + reason) |
| PUT | `/api/hotels/{id}/media/order` | `{ids:[...]}` new sort order |
| PATCH | `/api/hotels/{id}/media/{mediaId}` | `{caption}`; editing an approved photo sends it back to review |
| DELETE | `/api/hotels/{id}/media/{mediaId}` | 204 (soft delete: the review history stays, the file is removed, the photo disappears everywhere); 409 `MEDIA_LIVE` for an approved photo of a published hotel |
| GET | `/api/hotels/{id}/media/{mediaId}/file` | own file, `Cache-Control: no-store` |

Public (no token): `GET /api/hotels/{id}/media` -> `[{id, caption, sortOrder, width, height, credit}]` (`credit`: the `rightsNote` text, max 200 characters, only for an APPROVED photo whose `rightsSource` is `LICENSED`, else null) and
`GET /api/hotels/{id}/media/{mediaId}` -> image bytes, both only for scan CLEAN + review APPROVED photos of a public hotel
(else 404), `Cache-Control: public, max-age=300`, `X-Content-Type-Options: nosniff`.

`GET /api/hotels/search` results carry `coverMediaId` (UUID or null) and `coverCredit` (string or null, same rule as the gallery `credit`, taken from the same media row: only for an APPROVED photo whose `rightsSource` is `LICENSED`, max 200 characters, else null; clients show it as a one-line caption under the cover photo). `GET /api/hotels`, `GET /api/hotels/{id}` and `GET /api/hotels/discover` carry both too. The cover is the first CLEAN + APPROVED photo (sortOrder, then createdAt) of a PUBLISHED hotel, served from `GET /api/hotels/{id}/media/{coverMediaId}`; one query per page of results.

Admin (`ADMIN`): `GET /api/admin/hotel-media?status=&page=&size=`, `GET /api/admin/hotel-media/{mediaId}/file`,
`POST /api/admin/hotel-media/{mediaId}/decisions` `{decision: APPROVE | REJECT, reason}` (reason required for REJECT;
409 `ALREADY_DECIDED`). Every decision is an append-only row in `hotel_media_decisions`.

### 16.6 Order expiry and payment reconciliation (RM-27)

- Orders get a terminal status **`EXPIRED`**: a PENDING order whose holds lapsed (`holdExpiresAt` + 2 min grace) is closed
  by a job every 60s, its holds and pricing reservation are released and an `ORDER_EXPIRED` event is published.
  Paying it afterwards fails: payment confirm answers 409 `ORDER_EXPIRED` and the provider payment is cancelled.
  Cancel and cancellation preview treat EXPIRED as terminal.
- `GET /api/admin/payment-reconciliation?status=&page=&size=` (ADMIN, payment-service): decisions of the reconciliation job
  `{items:[{id, paymentIntentId, orderId, providerPaymentId, intentStatus, orderStatus, status, detail, createdAt}], page, size, total}`.
  `status` is `ESCROW_REPAIRED` (order CONFIRMED but escrow/ledger missing: rebuilt exactly as confirm would),
  `PROVIDER_CANCELLED` (order not paid: provider payment cancelled, intent CANCELLED) or `MANUAL_REVIEW`.
  D136: every item also has `notes:[{id, authorName, note, closes, createdAt}]` (oldest first) and `closed` (a note with `closes`).
- `POST /api/admin/payment-reconciliation/{id}/notes` (ADMIN) `{note (3..1000), close?}` -> the note; `authorName` is the admin's
  X-User-Email. Append only, never touches money. 400 VALIDATION_ERROR, 404 unknown finding.
- D136 month end (docs/contracts/MONTH-END-CONTRACT.md), ADMIN, read only:
  `GET /api/admin/month-end?month=YYYY-MM` -> `{month, monthOpen, from, to, rows:[{organizationId, currency, legalTitle, taxIdMissing,
  opening, sales, commission, withholding, released, ledgerDebits, adjustments, reservedForPayout, paidOut, closing, toPay, debt,
  itemCount, partnerBalance, balanced}] (partnerBalance/balanced only for the running month, else null), totals:[{currency, opening, released, closing, ledger, matchesLedger}]}`;
  `GET /api/admin/month-end.csv?month=` (UTF-8 BOM, `;`, decimal comma); `GET /api/admin/month-end/detail?month=&organizationId=`
  -> `{items:[{orderId, orderItemId, vertical, currency, releasedAt, sales, commission, withholding, net, status}], payoutLedger:[{at, type, currency, delta, reference}]}`;
  `GET /api/admin/month-end/waiting` -> `[{organizationId, currency, legalTitle, releasedOpen, since, businessDaysGone, late,
  bankAccountStatus, payoutProfileStatus, openRequestStatus}]` (every company with money owed, nothing is paid automatically).
- `GET /api/admin/ledger/orders/{id}` items carry `withholdingBase` and `withholdingRate` too (D136 3).

### 16.7 Notification delivery retries (RM-30)

FAILED e-mail/push notifications are retried automatically after 1m, 5m, 30m, 2h and 12h; after 5 attempts the status
becomes **`GAVE_UP`**. Responses carry `nextAttemptAt` and `lastError` (exception class only).
`GET /api/notifications/status/{status}` (ADMIN) lists by status. `POST /api/notifications/{id}/retry` (ADMIN) retries
now, also from GAVE_UP; it is rejected for SENT so a delivered message is never resent.

---

## 15. Service-to-service (internal) endpoints

`/internal/**` endpoints are **not** routed by the api-gateway (no gateway predicate matches them) and are never called by browsers or apps.
Services call each other directly (Eureka/Feign).

### X-Service-Token

Each service signs a short-lived JWT with its own Ed25519 key and sends it in the `X-Service-Token` header.
Claims: `iss` = calling service, `aud` = target service, `exp` <= 60 seconds, plus a `jti`. The receiving service verifies the signature with the
caller's public key, checks `aud`, and checks that `iss` is in the allowed caller list of the matching `/internal/**` route group
(`waylo.service-auth.routes` in that service's `application.yml`, shared code in the `service-auth-common` module).
Tokens are single use: an accepted `(iss, jti)` is remembered until `exp` + skew, and a reused token gets `401` ("replayed token").
The memory is per service instance (bounded at 100k entries, full cache fails closed).
Keys are generated by `python3 scripts/gen-service-keys.py` into `.env` (never printed). Verify with `python3 scripts/test-service-auth.py`.

Only signed `X-Service-Token` is accepted. The legacy shared `X-Internal-Token` / `INTERNAL_API_TOKEN` and the `WAYLO_SERVICE_AUTH_MODE` switch are retired; a service without keys cannot call or be called on `/internal`. A route marked `required: false` in its config (for example `/api/customers` and `/api/bookings`) accepts calls without a service token.

### Route groups and allowed callers

Read from `waylo.service-auth.routes` as currently on disk (uncommitted working tree).

| Callee service | Route prefix | Allowed callers |
|----------------|--------------|-----------------|
| auth-service | `/internal/access` | hotel-service, bus-service, car-rental-service, package-booking-service, payment-service |
| auth-service | `/internal/organizations` | hotel-service, bus-service, car-rental-service, notification-service |
| hotel-service | `/internal/hotels` | auth-service |
| hotel-service | `/internal/hotel-holds` | package-booking-service |
| car-rental-service | `/internal/car-holds` | package-booking-service |
| bus-service | `/internal/bus-holds` | package-booking-service |
| flight-seat-inventory-service | `/internal/flight-holds` | package-booking-service |
| pricing-service | `/internal/pricing` | package-booking-service |
| payment-service | `/internal/escrow-items` | package-booking-service |
| payment-service | `/internal/payments` | package-booking-service |
| payment-service | `/internal/supplier-payouts` | flight-seat-inventory-service (no in-code caller yet) |
| payment-service | `/internal/supplier-credits` | flight-seat-inventory-service (no in-code caller yet) |
| package-booking-service | `/internal/orders/items` | hotel-service, checkin-service |
| package-booking-service | `/internal/orders` | payment-service, notification-service |
| package-booking-service | `/api/bookings` (`required: false`) | package-booking-saga-orchestrator |
| crm-service | `/api/customers` (`required: false`) | notification-service |

Note: `/internal/orders/items` is more specific than `/internal/orders`, so item endpoints are limited to hotel-service and checkin-service.
A caller listed for a prefix may call every endpoint under it. Routes are matched in order, first match wins. An `/internal/**` path matching no configured route is fail-closed (no caller allowed).

### Endpoint inventory

| Method and path | Callee | Allowed callers |
|-----------------|--------|-----------------|
| `GET /internal/access` (query `userId`, `organizationId`, `permission`, optional hotel scope) | auth-service | hotel, bus, car-rental, package-booking, payment |
| `GET /internal/organizations/active-ids` | auth-service | hotel, bus, car-rental |
| `GET /internal/organizations/{id}` | auth-service | hotel, bus, car-rental |
| `GET /internal/organizations/{id}/contacts` | auth-service | notification (e-mails of ACTIVE ORGANIZATION_OWNER / HOTEL_OWNER members, `{"emails":[...]}`) |
| `GET /internal/hotels/{id}` | hotel-service | auth-service |
| `POST /internal/hotel-holds` | hotel-service | package-booking-service |
| `GET /internal/hotel-holds/{holdId}` | hotel-service | package-booking-service |
| `POST /internal/hotel-holds/{holdId}/confirm` | hotel-service | package-booking-service |
| `POST /internal/hotel-holds/{holdId}/release` | hotel-service | package-booking-service |
| `POST /internal/car-holds` | car-rental-service | package-booking-service |
| `POST /internal/car-holds/{id}/confirm` | car-rental-service | package-booking-service |
| `POST /internal/car-holds/{id}/release` | car-rental-service | package-booking-service |
| `POST /internal/bus-holds` | bus-service | package-booking-service |
| `POST /internal/bus-holds/{id}/confirm` | bus-service | package-booking-service |
| `POST /internal/bus-holds/{id}/release` | bus-service | package-booking-service |
| `POST /internal/flight-holds` | flight-seat-inventory-service | package-booking-service |
| `GET /internal/flight-holds/{id}` | flight-seat-inventory-service | package-booking-service |
| `POST /internal/flight-holds/{id}/confirm` | flight-seat-inventory-service | package-booking-service |
| `POST /internal/flight-holds/{id}/release` | flight-seat-inventory-service | package-booking-service |
| `GET /internal/flight-holds/{id}/refund-quote` | flight-seat-inventory-service | package-booking-service |
| `POST /internal/pricing/quote` | pricing-service | package-booking-service |
| `POST /internal/pricing/reservations/{orderId}/release` | pricing-service | package-booking-service |
| `POST /internal/escrow-items/{orderItemId}/release` | payment-service | package-booking-service |
| `POST /internal/escrow-items/{orderItemId}/cancellation-preview` | payment-service | package-booking-service |
| `POST /internal/escrow-items/{orderItemId}/cancel` | payment-service | package-booking-service |
| `POST /internal/escrow-items/{orderItemId}/no-show` | payment-service | package-booking-service |
| `POST /internal/escrow-items/{orderItemId}/refund` | payment-service | package-booking-service |
| `POST /internal/payments/orders/{orderId}/share-intents` | payment-service | package-booking-service |
| `POST /internal/payments/orders/{orderId}/share-intents/refund` | payment-service | package-booking-service |
| `POST /internal/supplier-payouts` | payment-service | flight-seat-inventory-service |
| `POST /internal/supplier-credits` | payment-service | flight-seat-inventory-service |
| `GET /internal/orders/items/{orderItemId}` | package-booking-service | hotel-service, checkin-service |
| `GET /internal/orders/items/{orderItemId}/review-eligibility` | package-booking-service | hotel-service, checkin-service |
| `GET /internal/orders/items/review-eligible` | package-booking-service | hotel-service, checkin-service |
| `GET /internal/orders/flight-items` (query `flightNumber`, `departureDate`) | package-booking-service | payment-service, notification-service |
| `GET /internal/orders/{id}` | package-booking-service | payment-service, notification-service |
| `POST /internal/orders/{id}/paid` | package-booking-service | payment-service, notification-service |

Hold request bodies are small DTOs owned by the callee (for example bus `HoldRequest`: `tripId, fromSeq, toSeq, passengers (1..5), principalUserId,
idempotencyKey, orderCorrelationId`; supplier movements `{supplier, orderId, orderItemId, amount, currency, idempotencyKey}`). Their per-field contracts are
described in the service contract files (`BUS-CONTRACT.md`, `CAR-RENTAL-CONTRACT.md`, `FLIGHT-SUPPLIER-CONTRACT.md`, `PACKAGE-ORDER-CONTRACT.md`, `CANCELLATION-CONTRACT.md`)
and were not re-expanded here.
Flight passenger identity: `POST /internal/flight-holds` accepts optional `identityType` (`TCKN | PASSPORT`), `identityNumber` (max 30) and `nationality`
(max 2), already validated by package-booking-service; they are stored on the seat hold as given and returned in full in the hold response.
`GET /internal/orders/items/{orderItemId}` adds the full `identityType`, `identityNumber` and `nationality` (null for non-flight and older items).

---

## 17. Curated packages (D118, package-booking-service)

Source: `docs/contracts/CURATED-PACKAGES-CONTRACT.md`. A partner organization (any business type) or Waylo publishes a
ready-made holiday: a hotel (optionally a room type) for N nights, a transport mode from an origin city and optionally a
rental car branch. No prices are stored; every price is live at the chosen dates. Envelope: `ApiResponse`
(`{ success, data, message, timestamp }`). Table `curated_packages` (Flyway V28) has no RLS; authorization is in the service.

### 17.1 Shapes

`CuratedPackage` (public):

```json
{ "id": "uuid", "ownerType": "WAYLO|PARTNER", "creatorName": "Waylo", "title": "...", "summary": "...",
  "description": null, "city": "İzmir", "nights": 3, "startFrom": "2027-05-01", "startTo": null,
  "hotel": { "id": "uuid", "name": "...", "stars": 4, "coverMediaId": "uuid|null", "coverCredit": "...|null",
             "roomTypeId": "uuid|null", "roomTypeName": "...|null" },
  "transport": { "mode": "FLIGHT|BUS|NONE", "originCity": "İstanbul|null" },
  "car": { "branchId": "uuid", "branchName": "...", "category": "SUV|null" },
  "publishedAt": "2026-12-14T09:00:00Z" }
```

`car` is null when the package has no car. `ManagedCuratedPackage` (partner and admin) has the same fields plus
`status` (`DRAFT|PENDING_REVIEW|PUBLISHED|REJECTED|ARCHIVED`), `rejectionReason`, `organizationId` (null for WAYLO),
`createdAt`, `updatedAt`, `submittedAt` and `orderCount` (orders with this package in status CONFIRMED).
Pages: `{ "items": [...], "page": 0, "size": 12, "total": 3 }`.

`CuratedPackageRequest` (POST and PUT body):

```json
{ "title": "5..80", "summary": "10..200", "description": "0..2000|null", "nights": 3,
  "startFrom": "date|null", "startTo": "date|null", "hotelId": "uuid", "roomTypeId": "uuid|null",
  "roomTypeName": "2..200|null", "transportMode": "FLIGHT|BUS|NONE", "originCity": "2..80|null",
  "carBranchId": "uuid|null", "carBranchName": "2..200, required with carBranchId",
  "carCategory": "ECONOMY|COMPACT|MIDSIZE|FULLSIZE|SUV|MINIVAN|VAN|LUXURY|null" }
```

Server rules: the hotel is read from hotel-service (must exist, be public and active); `city`, hotel name, stars,
`coverMediaId` and `coverCredit` are copied from it. A `roomTypeId` must belong to the hotel (its name is read from
hotel-service; the sent `roomTypeName` is used only when hotel-service cannot be reached). FLIGHT and BUS need an
`originCity` that is not the package city (case and Turkish letters ignored); NONE stores it as null. `startTo` must not be
before `startFrom`. Partner packages carry the organization name from auth-service as `creatorName`, refreshed on save.

### 17.2 Public (no token)

| Method | Path | Result |
|---|---|---|
| GET | `/api/curated-packages?city=&dateFrom=&dateTo=&page=0&size=12` | `CuratedPackagePage` of PUBLISHED packages whose window has not ended, newest `publishedAt` first; `size` 1..50; `city` ignores case and Turkish letters; `dateFrom`/`dateTo` (yyyy-MM-dd, optional, z4): only packages with a start day in their window on or after `dateFrom` (and today) whose check-out (start + nights) is not after `dateTo`; 422 PACKAGE_INVALID `dateTo` before `dateFrom`. No price filter: package prices are computed live per date |
| GET | `/api/curated-packages/{id}` | `CuratedPackage`; 404 PACKAGE_NOT_FOUND unless PUBLISHED |

### 17.3 Partner (`X-User-Id`, permission PACKAGE_MANAGE)

PACKAGE_MANAGE: ORGANIZATION_OWNER (any business type), HOTEL_OWNER, HOTEL_MANAGER. HOTEL_STAFF gets 403. A package of
another organization is 404 PACKAGE_NOT_FOUND. Base: `/api/partner/organizations/{orgId}/curated-packages`.

| Method | Path | Result |
|---|---|---|
| GET | base | list of `ManagedCuratedPackage` (not ARCHIVED), `updatedAt` desc |
| POST | base | 201, new DRAFT; 409 PACKAGE_LIMIT at 50 packages that are not archived |
| GET | `base/{id}` | `ManagedCuratedPackage` |
| PUT | `base/{id}` | only DRAFT or REJECTED, else 409 PACKAGE_NOT_EDITABLE |
| POST | `base/{id}/submit` | DRAFT or REJECTED to PENDING_REVIEW, clears `rejectionReason` |
| POST | `base/{id}/withdraw` | PENDING_REVIEW or PUBLISHED to DRAFT |
| DELETE | `base/{id}` | archive (terminal), 204 |

### 17.4 Admin (`X-User-Role: ADMIN`)

| Method | Path | Result |
|---|---|---|
| GET | `/api/admin/curated-packages?status=&ownerType=&page=0&size=20` | `ManagedCuratedPackagePage`, `updatedAt` desc |
| GET | `/api/admin/curated-packages/{id}` | `ManagedCuratedPackage` (any owner and state) |
| POST | `/api/admin/curated-packages` | 201, WAYLO DRAFT (`organizationId` null, `creatorName` "Waylo") |
| PUT | `/api/admin/curated-packages/{id}` | WAYLO DRAFT only, else 409 PACKAGE_NOT_EDITABLE |
| POST | `/api/admin/curated-packages/{id}/publish` | WAYLO DRAFT or PARTNER PENDING_REVIEW to PUBLISHED |
| POST | `/api/admin/curated-packages/{id}/reject` | body `{ "reason": "5..500" }`; PARTNER PENDING_REVIEW or PUBLISHED to REJECTED |
| POST | `/api/admin/curated-packages/{id}/unpublish` | WAYLO PUBLISHED to DRAFT |
| DELETE | `/api/admin/curated-packages/{id}` | archive (terminal), 204 |

Submit, publish and approve also require `startTo` to be null or not before today (Europe/Istanbul), else 422
PACKAGE_INVALID with field `startTo`. Every other transition is 409 PACKAGE_STATE.

### 17.5 Order link

`POST /api/orders/package` accepts an optional top-level `curatedPackageId`. If the package is not PUBLISHED the call
fails with 422 PACKAGE_UNAVAILABLE before any hold is taken. The value is stored in `orders.curated_package_id` and
returned as `curatedPackageId` in every `OrderResponse` (null when absent). Items and prices are not compared with the
package.

`OrderResponse` also carries `paidAt` (D116, ISO instant): set once when the payment confirms the order (PENDING to
CONFIRMED, column `orders.paid_at`, Flyway V29). Null before payment and for orders confirmed before V29. The booking
document shows it as "Ödeme tarihi" only when present.

### 17.5a Review event (section 9)

On every admin decision on a PARTNER package, package-booking-service writes an outbox event in the same transaction
(never for WAYLO packages): topic `curated-package-events`, key = packageId, Kafka type token `curatedPackageReviewed`.

```json
{ "eventId": "uuid", "eventType": "CURATED_PACKAGE_REVIEWED", "occurredAt": "2026-12-14T12:00:00Z",
  "source": "package-booking-service", "packageId": "uuid", "organizationId": "uuid", "title": "...",
  "decision": "PUBLISHED | REJECTED | TAKEN_DOWN", "reason": "... or null" }
```

`publish` of a PENDING_REVIEW package gives PUBLISHED (reason null); `reject` of a PENDING_REVIEW package gives REJECTED,
of a PUBLISHED package TAKEN_DOWN. notification-service mails the organization contacts.

### 17.6 Errors

Standard `ErrorResponse` (`status`, `error` = code, `message`, `path`, `timestamp`, `details`). PACKAGE_INVALID carries
`details.field` (`title`, `summary`, `description`, `nights`, `startTo`, `hotelId`, `roomTypeId`, `roomTypeName`,
`transportMode`, `originCity`, `carBranchName`, `carCategory`, `reason`).

| Code | HTTP |
|---|---|
| PACKAGE_NOT_FOUND | 404 |
| PACKAGE_INVALID | 422 (+ `details.field`) |
| PACKAGE_NOT_EDITABLE | 409 |
| PACKAGE_STATE | 409 |
| PACKAGE_LIMIT | 409 |
| PACKAGE_UNAVAILABLE | 422 |
| FORBIDDEN (no PACKAGE_MANAGE, not ADMIN) | 403 |
| HOTEL_UNAVAILABLE, ORGANIZATION_UNAVAILABLE, AUTHORIZATION_UNAVAILABLE | 503 |

---

## 18. Tours of travel agencies (DECISIONS-3112-CONTRACT 8, package-booking-service)

Business type `TRAVEL_AGENCY` (auth V16, company only), permission `TOUR_MANAGE` (organization owner of an agency).
Tables V36 (agency_documents, tours, tour_photos, tour_departures), V37 (tour_holds), V38 (order_items.tour_passengers_json).
All bodies are wrapped in `ApiResponse` (`data`). Errors use the SplitException shape `{status, error, message}`.

### 18.1 Public (no token)
| Method | Path | Notes |
|---|---|---|
| GET | `/api/tours?city=&to=&dateFrom=&dateTo=&minDays=&maxDays=&maxPrice=&sort=&page=&size=` | D127. PUBLISHED tours of agencies with a valid TÜRSAB certificate: `{items: [{id, title, summary, departureCity, places, days, nights, priceFrom, currency, coverUrl, nextDeparture, agencyName, guaranteed, minPeople, sold}], page, size, total}`. All filters optional, without them the answer is as before. `city` departure city and `to` place or title (both folded: Turkish letters, case); `dateFrom`/`dateTo` (yyyy-MM-dd) keep tours with a departure on sale that starts on or after `dateFrom` and whose last day (start + days - 1) is not after `dateTo` (z4: the whole tour fits), the card then shows the first departure of the range (`nextDeparture`, its `guaranteed`, `minPeople`, confirmed places `sold`) and the cheapest adult price of the range (`priceFrom`); `minDays`/`maxDays` on the tour's days; `maxPrice` on that cheapest adult price; `sort` = `date` (default, next departure, tours without one last) \| `price` \| `duration`. "On sale" is the tour page rule (state, sales closing time, decision day). `total` and the pages count only what is shown. 400 `TOUR_QUERY_INVALID` with the field first in the message (`dateTo` before `dateFrom`, a date not yyyy-MM-dd, negative `maxPrice`, `minDays`/`maxDays` below 1 or crossed, unknown `sort`). |
| GET | `/api/tours/places` | D127: places and departure cities of the tours on sale now, `[{name, tours}]`, most tours first, at most 50 (suggestions for "Nereye" and "Nereden"). |
| GET | `/api/tours/{id}` | PUBLISHED tour with plan, included, excluded, rules, prices, approved `photoUrls` with `photoCredits` (same order, null = own photo), sellable future `departures` (with `freeCancelUntil`, confirmed places `sold`) and `agencyName`, `tursabNumber` (approved TÜRSAB document), `insurance` ({insurer, policyNumber, validFrom, validUntil} of the approved policy covering today, null when none; TOUR-TRUST-CONTRACT 1); else 404 TOUR_NOT_FOUND |
| GET | `/api/tours/{id}/photos/{photoId}` | the image file, only APPROVED photos of a PUBLISHED tour |

### 18.2 Partner (`X-User-Id`, TOUR_MANAGE)
Prefix `/api/partner/organizations/{orgId}`.
| Method | Path | Notes |
|---|---|---|
| GET, POST | `/tours` | list (not archived) / create a DRAFT. Body: `{title 5..100, summary 10..300, description, departureCity, places[], days 1..60, nights 0..days, plan[{day, title, text}], included[], excluded[], meetingPoint, languages, minAge, maxAge, accessibilityNote, freeCancelDays 1..30 (default 30, Paket Tur Sözleşmeleri Yönetmeliği m.16: no deduction until 30 days before the start), priceAdult > 0, priceChild, childMaxAge 0..17 (required with priceChild), singleSupplement (null = no single room)}` |
| GET, PUT, DELETE | `/tours/{id}` | read with photos and departures (`sold` = paid places) / edit a DRAFT or REJECTED tour (409 TOUR_NOT_EDITABLE) / archive (409 TOUR_STATE with sold future departures) |
| POST | `/tours/{id}/submit`, `/tours/{id}/withdraw` | DRAFT/REJECTED -> PENDING_REVIEW (needs one photo) / PENDING_REVIEW or PUBLISHED -> DRAFT |
| POST, GET, DELETE | `/tours/{id}/photos` (multipart `file`, optional `credit` up to 300 chars, V42), `/tours/{id}/photos/{photoId}` | JPEG, PNG or WebP by magic bytes, at most 10 MB, 12 per tour; new photos are PENDING. Only a refused photo is mailed to the agency |
| POST | `/tours/{id}/departures` | `{date, time, capacity 1..1000, priceAdult, priceChild, minPeople}` -> OPEN |
| PUT | `/tours/{id}/departures/{depId}` | capacity never below held plus sold places; date fixed once places are sold |
| POST | `/tours/{id}/departures/{depId}/state` | `{state: OPEN|GUARANTEED|CLOSED}`; OPEN becomes GUARANTEED by itself when paid places reach `minPeople` |
| POST | `/tours/{id}/departures/{depId}/go` | "Yine de yap": run below the minimum (GUARANTEED). Every departure answer (partner, admin, public) has `decisionDate` (start minus 20 days, null without `minPeople`) and `decisionPending` (day passed, not decided, no new bookings). `minPeople` needs `decisionDate` not in the past, else 422. Admin: `GET /api/admin/tours/departures/min-decisions` lists due and overdue ones (DECISIONS-3112 8.4a) |
| POST | `/tours/{id}/departures/{depId}/cancel` | `{reason 5..500}`: CANCELLED, unpaid holds released, every paid hold refunded in full on the seller cancellation path (same as a bus trip cancelled by its company: split payers, promo and points included), customers mailed with "{agency} bu turu iptal etti: {reason}". Locks the departure row; 409 TOUR_VOUCHER_SCANNED ("Bu kalkışta okutulmuş bilet var. İptal için Waylo'ya yazın.") when a voucher of it is scanned. Works about 20 s, then the refund job (every minute, growing pause up to 30 min, only 409/422 final, V40) does the rest. An unpaid hold is released HELD-only; one a payment confirmed meanwhile is refunded. Answer `{departure, refundedHolds, releasedHolds, failedHolds, refundsRunning}`; `departure.refundsRunning` also on the tour read |
| GET | `/tours/{id}/departures/{depId}/travellers` | paid travellers like the bus manifest: name, age on the departure day, `identity` (masked), `identityType`, `identityNumber` (full, for the compulsory insurance, never logged), `nationality`, `birthDate`, guardian, `contactPhone`, `contactEmail` |
| GET, POST | `/agency-documents` (multipart `file`, `type` TURSAB_CERTIFICATE, TAX_CERTIFICATE or PACKAGE_TOUR_INSURANCE, `documentNumber` (policy number), `validUntil`; for the insurance also `insurer` and `validFrom`, all required, 422 `TOUR_INVALID` otherwise) | PDF, JPEG or PNG, 10 MB; new documents are PENDING. Answer has `insurer`, `validFrom` (null for the others) |
| GET | `/agency-documents/{id}/file` | the file |

### 18.3 Admin (`X-User-Role: ADMIN`)
| Method | Path | Notes |
|---|---|---|
| GET | `/api/admin/tours?status=` | page of tours |
| GET | `/api/admin/tours/{id}` | tour with photos and departures |
| POST | `/api/admin/tours/{id}/publish` | PENDING_REVIEW -> PUBLISHED; 409 AGENCY_NOT_VERIFIED without an approved TÜRSAB document, 409 PHOTO_NOT_APPROVED without an approved photo |
| POST | `/api/admin/tours/{id}/reject` | `{reason 5..500}`, PENDING_REVIEW or PUBLISHED -> REJECTED |
| GET, POST | `/api/admin/tours/photos/{photoId}`, `.../approve`, `.../reject` (`{reason}`) | photo review |
| GET | `/api/admin/agency-documents?status=` | documents |
| GET, POST | `/api/admin/agency-documents/{id}/file`, `.../approve`, `.../reject` (`{reason}`) | document review: approve a PENDING one, reject a PENDING or APPROVED one (taken back, `revoked`). A TÜRSAB certificate counts while APPROVED and not past `validUntil`; without one the tours leave the list, the detail is 404 and a hold 409 DEPARTURE_NOT_ON_SALE. The package tour insurance counts while APPROVED and today is within validFrom..validUntil: publish needs it (409 INSURANCE_MISSING); from 2027-02-01 (grace day) list, detail and hold treat a missing policy like a missing TÜRSAB certificate. Every decision (document, tour published/returned, photo) writes a PartnerDecisionEvent (partner-events, source package-booking-service, subjectType DOCUMENT, TOUR, TOUR_PHOTO) |

### 18.4 Ordering a tour
`POST /api/orders/package` with an item `{vertical: "TOUR", contactPhone, contactEmail, tour: {departureId, singleRooms, travellers: [{firstName, lastName, identityType TCKN|PASSPORT, identityNumber, nationality, birthDate, guardianName, guardianPhone, guardianOf}]}}`.
The hold is taken in the same database with one conditional update (the last place is sold once), 15 minutes, extended at checkout like every hold.
Price per traveller (child price up to `childMaxAge` on the departure day, else adult) plus single rooms; tax lines from the admin tax table (vertical TOUR, pricing V6), commission from payment's TOUR rate (payment V26, no sale without it: 422 COMMISSION_RATE_MISSING).
Under 18 on the departure day: guardian name and phone, or `guardianOf` (1-based number of an adult of the same purchase) and a phone.
Errors: 422 GUARDIAN_REQUIRED, INVALID_BIRTH_DATE, AGE_NOT_ALLOWED (message "Passenger N: ..."), 422 SINGLE_ROOM_NOT_OFFERED, TOUR_PARTY_INVALID, 409 TOUR_SOLD_OUT, DEPARTURE_NOT_ON_SALE (not published, CLOSED/CANCELLED, less than `waylo.bus.sales-close-minutes` (30) before the start, no valid TÜRSAB), 409 CART_ITEM_EXPIRED at checkout, 422 TOUR_HOLD_GONE at confirm (payment voids; in a package only the tour item is refunded), 400 INVALID_IDENTITY, DUPLICATE_IDENTITY.
Departures carry `freeCancelUntil` (last free day = date minus freeCancelDays). The order item's `freeCancellationUntil` is the end of that Istanbul day (hours = (N - 1) * 24 + departure hour). TOUR items also carry `tourTravellers` ([{name, type}]) and `tourMeetingPoint` (V40 snapshot).
Since 01.01.2027 TOUR items also carry `tourDeparture: {minPeople (int|null), sold (int, confirmed places of the departure), state (OPEN|GUARANTEED|CLOSED|CANCELLED), decisionDate (yyyy-MM-dd|null, start date minus 20 days, null without a minimum)}`, read LIVE from the departure (one read per order, no snapshot); null on other verticals.
Partner edit (m.10): with sold future departures, days, nights, departure city, places, programme, meeting point and included cannot change (409 TOUR_ESSENTIALS_LOCKED with the reason); prices, photos and texts can. The date of a departure with held or sold places cannot change.
Cancellation: the tour's own terms, FREE_UNTIL N (1..30) days before the departure time, then no refund; 31 days before is always a full refund. A force majeure refund (m.16/4) is done by operations with the existing staff refund. A TOUR item carries `tourId`, `agencyName`, `tursabNumber` (V39, snapshot at the sale) and `tourSale` (V48 JSON of what the buyer was shown: `insurance`; null on old rows); a single TOUR item can be cancelled on its own. Voucher valid on the departure day (Istanbul); the agency scans it with `/partner/redeem`, which releases the money; no scan by the end of the day is a no-show.

---


## Enums Reference

| Enum | Values |
|------|--------|
| **FlightStatus** | `SCHEDULED`, `CANCELLED` |
| **RoomType** | `SINGLE`, `DOUBLE`, `SUITE`, `DELUXE`, `FAMILY` |
| **RoomStatus** | `AVAILABLE`, `RESERVED`, `OCCUPIED`, `MAINTENANCE` |
| **CarCategory** | `ECONOMY`, `COMPACT`, `MIDSIZE`, `FULLSIZE`, `SUV`, `MINIVAN`, `VAN`, `LUXURY` |
| **FuelType** | `PETROL`, `DIESEL`, `HYBRID`, `ELECTRIC`, `LPG` |
| **Transmission** | `MANUAL`, `AUTOMATIC` |
| **RentalStatus** | `HELD`, `CONFIRMED`, `CANCELLED`, `EXPIRED` |
| **DocumentStatus** | `PENDING`, `APPROVED`, `REJECTED` |
| **BookingStatus** | `PENDING`, `CONFIRMED`, `CANCELLED`, `FAILED`, `PARTIALLY_CONFIRMED` |
| **PaymentStatus** | `PENDING`, `COMPLETED`, `FAILED`, `REFUNDED` |
| **PaymentMethod** | `CREDIT_CARD`, `DEBIT_CARD`, `BANK_TRANSFER`, `MOCK` |
| **CustomerTier** | `BRONZE`, `SILVER`, `GOLD`, `PLATINUM` |
| **CheckinStatus** | `NOT_CHECKED_IN`, `CHECKED_IN`, `BOARDING_PASS_ISSUED`, `BOARDED`, `CANCELLED` |
| **NotificationType** | `EMAIL`, `SMS`, `PUSH` |
| **NotificationStatus** | `PENDING`, `SENT`, `FAILED`, `RETRYING` |
| **PricingType** | `FLIGHT`, `HOTEL`, `CAR_RENTAL`, `PACKAGE_DISCOUNT` |
| **SagaStatus** | `STARTED`, `FLIGHT_RESERVED`, `HOTEL_RESERVED`, `CAR_RESERVED`, `PAYMENT_COMPLETED`, `CONFIRMED`, `COMPENSATING`, `COMPENSATED`, `FAILED` |
| **SagaStepType** | `RESERVE_FLIGHT`, `RESERVE_HOTEL`, `RESERVE_CAR`, `PROCESS_PAYMENT`, `CONFIRM_BOOKING`, `COMPENSATE_FLIGHT`, `COMPENSATE_HOTEL`, `COMPENSATE_CAR`, `COMPENSATE_PAYMENT` |
| **SagaStepStatus** | `PENDING`, `IN_PROGRESS`, `COMPLETED`, `FAILED`, `COMPENSATED`, `SKIPPED` |
| **ScenarioType** | `FLIGHT_SEARCH`, `HOTEL_SEARCH`, `CAR_SEARCH`, `PACKAGE_BOOKING`, `FULL_FLOW`, `MIXED` |
| **SimulationStatus** | `IDLE`, `RUNNING`, `COMPLETED`, `FAILED`, `CANCELLED` |

---

## Kafka Events

| Topic | Event | Producer | Consumers |
|-------|-------|----------|-----------|
| `friend-events` | `FriendEvent` (`friendEvent`, FRIEND_REQUESTED / FRIEND_ACCEPTED, fields `recipientId`, `actorId`, `actorDisplayName`) | crm-service (outbox) | notification-service (in-app/push + e-mail) |
| `order-events` (split bill) | `OrderEvent` tokens `splitInvited`, `splitShareDeclined`, `splitConsentCode`, `splitCompleted`, `splitExpired` (eventType SPLIT_*; fields `recipientId` or `recipientIds`, `ownerDisplayName`, `payerDisplayName`, `participantDisplayName`, `shareAmount`, `shareParts` (D145, people the share pays for), `currency`, `deadlineAt`, `consentCode`, `refundAmount`) | package-booking-service | notification-service (in-app/push + e-mail; the consent code only goes to that user) |
| `flight-events` | `FlightCreatedEvent` | flight-service | flight-seat-inventory-service |
| `flight-events` | `FlightCancelledEvent` | flight-service | package-booking-service, notification-service |
| `booking-events` | `BookingCreatedEvent` | package-booking-service | saga-orchestrator, notification-service, crm-service |
| `booking-events` | `BookingCancelledEvent` | package-booking-service | notification-service, crm-service |
| `payment-events` | `PaymentCompletedEvent` | payment-service | saga-orchestrator, notification-service |
| `payment-events` | `PaymentRefundedEvent` | payment-service | saga-orchestrator, notification-service |
| `support-events` | `SupportCaseUpdatedEvent` (`supportCaseUpdated`, kind ANSWERED/CLOSED) | crm-service (outbox) | notification-service (customer e-mail) |

---

## Architecture

### Service Map

| Service | Port | Database | Dependencies |
|---------|------|----------|-------------|
| api-gateway | 8080 | - | Eureka |
| config-service | 8888 | - | - |
| discovery-service | 8761 | - | Config |
| flight-service | 8081 | flight_db | Postgres, Kafka, Redis, Eureka |
| flight-seat-inventory-service | 8082 | flight_seat_inventory_db | Postgres, Kafka, Redis, Eureka |
| hotel-service | 8083 | hotel_db | Postgres, Kafka, Redis, Eureka |
| car-rental-service | 8084 | car_rental_db | Postgres, Kafka, Redis, Eureka |
| package-booking-service | 8085 | package_booking_db | Postgres, Kafka, Redis, Eureka, Feign |
| pricing-service | 8086 | pricing_db | Postgres, Kafka, Redis, Eureka |
| payment-service | 8087 | payment_db | Postgres, Kafka, Redis, Eureka |
| crm-service | 8088 | crm_db | Postgres, Kafka, Redis, Eureka |
| checkin-service | 8089 | checkin_db | Postgres, Kafka, Redis, Eureka, Feign |
| notification-service | 8090 | notification_db | Postgres, Kafka, Eureka |
| saga-orchestrator | 8091 | saga_db | Postgres, Kafka, Redis, Eureka, Feign |
| traffic-simulator | 8095 | - (in-memory) | - |

### Inter-Service Communication (OpenFeign)

```
checkin-service        --> flight-service
package-booking-service --> flight-service, hotel-service, car-rental-service
saga-orchestrator      --> flight-seat-inventory-service, payment-service, package-booking-service
```

### Running with Docker

```bash
# Build all services
./gradlew build -x test

# Start infrastructure + all services
docker compose up -d

# Check service health
curl http://localhost:8080/actuator/health

# View Eureka dashboard
open http://localhost:8761

# View pgAdmin
open http://localhost:5050  # admin@waylo.com / admin
```

## Other changes (2026-10-24)

- **Quotes (`POST /api/quotes`), rentals (`POST /api/rentals/**`) and seat reserve (`POST /api/seat-inventory/seats/{flightNumber}/reserve`)**:
  platform ADMIN gets 403 `ADMIN_CANNOT_PURCHASE`.
- **Account deletion**: `DELETE /api/me` with body `{"password": "..."}` -> 204. The user is soft-deleted (`deletedAt`),
  email anonymized to `deleted+{id}@deleted.invalid`, memberships revoked.
- **Admin organizations**: `GET /api/admin/organizations?status=&page=&size=` (ADMIN only, 403 otherwise).
  `status` omitted or `PENDING` -> PENDING with a sent application (`submittedAt` set); `DRAFT` -> PENDING never sent or
  returned; `status=ALL` -> every status except ARCHIVED; or one of ACTIVE|SUSPENDED|ARCHIVED.
  `page` default 0, `size` default 100, max 100. Response: `{success, message, data:[{id, name, status, businessType,
  legalType, contactName, contactTitle, contactPhone, submittedAt, createdAt, statusReason, statusChangedBy,
  statusChangedAt, ownerName, ownerEmail}], total}` (owner: the first ORGANIZATION_OWNER).
- **Admin users**: `GET /api/admin/users?page=&size=&q=` (ADMIN only). `q` is a case-insensitive prefix match on email,
  first name, last name or full name; `size` default 20, max 100. Response: `{success, message, data:[{id,email,fullName,role,
  verified,deletedAt}], total}`; deleted users have non-null `deletedAt` and an anonymized email.
  `GET /api/admin/users?email=x` still returns the single-user `{success,message,data:{...same fields}}` (404 if missing).
- **Rate limits (gateway, per client IP, per minute)**: login 10, register 5, forgot-password 3, resend-verification 3,
  refresh 30. Exceeding returns 429. Fails open if Redis is down.

### 16.9 Friends for split bills (crm-service)

Customer endpoints (gateway `/api/friends`, `/api/friends/**`, own data only, `X-User-Id` required). Other users are shown as first name + last initial ("Ece K."), e-mails are never returned.

| Method | Path | Notes |
|--------|------|-------|
| POST | `/api/friends/requests` | Body `{ "email": "..." }`. Always `202` with the same body whether or not the e-mail belongs to an account (no account enumeration). Creates a PENDING request when the customer exists, is not the caller and no row exists for the pair; a DECLINED request older than 7 days can be sent again. Publishes `FRIEND_REQUESTED` to the addressee. |
| POST | `/api/friends/requests` (limit) | At most 30 friend requests per requester per rolling 24 h (counted from `friendships.created_at`); the 31st is `429 FRIEND_REQUEST_LIMIT`, regardless of the e-mail. Below the limit the response stays the same for known and unknown e-mails. |
| GET | `/api/friends` | Accepted friends `[{ userId, displayName }]`. |
| GET | `/api/friends/requests` | `{ incoming: [{ id, displayName, createdAt }], outgoing: [...] }` (PENDING only). |
| POST | `/api/friends/requests/{id}/accept` | Addressee only, else 404. Publishes `FRIEND_ACCEPTED` to the requester. |
| POST | `/api/friends/requests/{id}/decline` | Addressee only, else 404. |
| DELETE | `/api/friends/{userId}` | Either side removes an accepted friendship, else 404. |

Internal (verified `X-Service-Token`, caller package-booking-service; customers and admins get 401):

| Method | Path | Response |
|--------|------|----------|
| GET | `/internal/friends/check?userId=&others=a,b,c` | `{ allFriends, notFriends: [ids] }` (max 200 ids) |
| GET | `/internal/customers/display-names?ids=a,b` | `{ "<id>": "Ece K." }` (unknown ids are omitted) |

### 16.9a Favourite hotels (crm-service, SEARCH-DISCOVERY-CONTRACT.md section 8, V6)

Customer endpoints (gateway `/api/favourites`, `/api/favourites/**`, own data only, `X-User-Id` required). The hotel id is not validated against hotel-service. At most 200 favourites per customer.

| Method | Path | Notes |
|--------|------|-------|
| GET | `/api/favourites/hotels` | `ApiResponse` of `[{ hotelId, createdAt }]`, newest first. |
| PUT | `/api/favourites/hotels/{hotelId}` | Idempotent add, `204`. A new favourite beyond the limit is 422 `FAVOURITES_LIMIT`. |
| DELETE | `/api/favourites/hotels/{hotelId}` | Idempotent remove, `204`. |

### 16.9a2 Price alerts (crm-service, SEARCH-DISCOVERY-CONTRACT.md section 18, V7)

Customer endpoints (gateway `/api/price-alerts`, `/api/price-alerts/**`, own data only): anonymous 401, roles other than `USER` 403.
Alert fields: `{ id, vertical (FLIGHT|BUS), origin, destination, travelDate, adults, currency, baselinePrice, lastPrice, lastNotifiedPrice, status (ACTIVE|EXPIRED), lastCheckedAt, createdAt }`. Prices are per passenger; `lastPrice` null = nothing on sale at the last check.

| Method | Path | Notes |
|--------|------|-------|
| GET | `/api/price-alerts` | `ApiResponse` of alerts: ACTIVE first (travel date ascending), then EXPIRED with a travel date in the last 30 days (newest first). |
| POST | `/api/price-alerts` | Body `{ vertical, origin, destination, travelDate: "2026-12-12", adults? }`. Flights: IATA codes (trimmed, upper-cased), adults 1..9; buses: city as typed (trimmed, matched case/Turkish-letter insensitive), adults must be 1 (missing = 1). `201` + alert; the same search again `200` + the existing alert. 400 `PRICE_ALERT_INVALID`: unknown vertical, blank or equal places, bad adults, travel date before today (Europe/Istanbul) or more than 330 days ahead, bad date, or the same search as an EXPIRED alert. 422 `PRICE_ALERT_LIMIT` with 10 ACTIVE alerts. The current minimum is read once (best effort) as `baselinePrice` / `lastPrice`. |
| DELETE | `/api/price-alerts/{id}` | `204`; unknown or another customer's id `404`. |

Checking job: every 30 minutes (`waylo.price-alerts.check-ms`, initial delay `waylo.price-alerts.initial-delay-ms`), up to 200 ACTIVE alerts, never or oldest checked first, via the flight / bus fare calendars (`days=1`). Past travel date -> EXPIRED. 5xx / timeout: skipped, unchanged. 4xx: only `lastCheckedAt`. Drop when `price <= reference - max(reference x 5 %, 25.00)` (reference = `lastNotifiedPrice`, else `baselinePrice`).
Event (outbox, topic `price-alert-events`, key customerId, type token `priceAlertEvent`): `{ eventId, eventType: "PRICE_DROPPED", customerId, alertId, vertical, origin, destination, travelDate, adults, oldPrice, newPrice, currency, occurredAt, source }`. notification-service sends one PUSH (in-app list): "Fiyat düştü: IST → AYT, 12 Aralık" / "En düşük fiyat kişi başı 1.650,00 TL'den 1.480,00 TL'ye indi." plus the search link; no e-mail.

### 16.9b Split bill orders (package-booking-service, SPLIT-BILL-CONTRACT.md section 2, V14)

Customer endpoints (`X-User-Id` required, `ApiResponse` envelope). Gateway: `/api/orders/**` and `/api/split-invitations`.
Shares are equal, rounded down to kurus, the remainder goes to the owner's share. Deadline = order `createdAt` + `waylo.split.deadline-minutes`
(env `SPLIT_DEADLINE_MINUTES`, default 1440; a split whose deadline would be less than 1 minute away is 422 `ORDER_NOT_SPLITTABLE`);
every item hold is extended to it and `holdExpiresAt` of the order becomes it.
The expiry job runs every `waylo.split.expiry.interval-ms` (env `SPLIT_EXPIRY_INTERVAL_MS`, default 30000).

| Method | Path | Who | Notes |
|--------|------|-----|-------|
| POST | `/api/orders/{id}/split` | owner | Body `{ participantIds: [1..9 uuids], ownerParts?: 1-9, parts?: { uuid: 1-9 } }` -> 201 split view (each share has `parts`). D145: `parts` is how many people a share pays for (missing = 1). Shares: every friend floor(T x parts / sum of parts) to the kuruş, the owner the rest, so all parts 1 is the equal split to the kuruş. Sum of all parts, owner included, at most 10: payment-service ShareAllocation assumes MAX_PEOPLE = 10, i.e. every share at least floor(T/10), so each share gets a part of every item and fee on cancellation. 422 `SPLIT_PARTS_INVALID` (a part outside 1-9, sum over 10, a key not among participantIds). 422 `SPLIT_PARTICIPANTS_INVALID` (empty, >9, duplicates, owner), 422 `ORDER_NOT_SPLITTABLE` (not PENDING or holds already expired), 409 `SPLIT_EXISTS`, 422 `SPLIT_NOT_FRIENDS`, 409 `SPLIT_HOLD_UNAVAILABLE` (a vertical refused the extension, order unchanged), 503 `FRIENDS_UNAVAILABLE`. Publishes `splitInvited` per participant. |
| GET | `/api/orders/{id}/split` | owner or share holder | Split view. 200 with `data: null` when the order is not split (D135, was 404). |
| POST | `/api/orders/{id}/split/shares/{shareId}/accept` | share participant | INVITED -> ACCEPTED (idempotent). |
| POST | `/api/orders/{id}/split/shares/{shareId}/decline` | share participant (not the owner) | INVITED/ACCEPTED -> DECLINED, publishes `splitShareDeclined` to the owner. |
| POST | `/api/orders/{id}/split/shares/{shareId}/reassign` | owner | Body `{ participantId }`, DECLINED share only, amount and `parts` stay with the share: another accepted friend -> INVITED (+ `splitInvited`), the owner -> ACCEPTED. 422 `SPLIT_PARTICIPANTS_INVALID` (already has a share), 422 `SPLIT_NOT_FRIENDS`. |
| POST | `/api/orders/{id}/split/cancel` | owner | Split CANCELLED, order CANCELLED, holds released, every PAID share refunded in full. |
| POST | `/api/orders/{id}/split/shares/{shareId}/consent-requests` | owner or share holder, not the share's participant | 202 `{ shareId, expiresAt }`. Sends a 6 digit one-time code (10 min, 5 attempts, replaces the caller's previous code for that share) ONLY to the share's participant (`splitConsentCode`). The code is never returned or logged. 422 `CONSENT_NOT_NEEDED` for your own share. |
| POST | `/api/orders/{id}/split/shares/{shareId}/consent-requests` (limit) | At most 5 requests per (share, payer) per rolling hour (counted from `split_consent_codes.created_at`); the 6th is `429 CONSENT_REQUEST_LIMIT`. |
| POST | `/api/orders/{id}/split/shares/{shareId}/payment-intent` | own ACCEPTED share, or someone else's with `{ consentCode }` | 201 `{ intentId, amount, currency }`; confirm with `POST /api/payments/intents/{intentId}/confirm`. 422 `CONSENT_CODE_REQUIRED`, 422 `CONSENT_CODE_INVALID` (wrong, expired, used or 5 attempts, attempts are counted), 409 `SHARE_ALREADY_PAID`. |
| GET | `/api/split-invitations` | any customer | Caller's shares in OPEN splits of other people's orders, by deadline. |

State errors on any action: 409 `SPLIT_NOT_OPEN` (split not OPEN or deadline passed), 409 `SHARE_STATE_INVALID`, 403 `FORBIDDEN`, 404 `NOT_FOUND`.

Response shapes:
- Split view: `{ orderId, status (OPEN|COMPLETED|EXPIRED|CANCELLED), ownerId, ownerDisplayName, deadlineAt, myShareId, currency, totalAmount, shares: [{ shareId, participantId, displayName, amount, currency, status (INVITED|ACCEPTED|DECLINED|PAID|REFUNDED), paidByDisplayName, paidAt }] }`.
- Invitation: `{ orderId, ownerDisplayName, items: [one-line descriptions], totalAmount, currency, myShareId, myShareAmount, myShareStatus, status, deadlineAt }`.
- Display names come from crm-service and are `null` when it is unavailable.

Internal (service token, caller payment-service): `POST /internal/orders/{id}/split/shares/{shareId}/paid { intentId, payerId }`
-> split view, idempotent (an already PAID share is a no-op). When every share is PAID the split becomes COMPLETED and the normal
order paid path runs (holds confirmed, vouchers issued, `ORDER_PAID`), then `splitCompleted` goes to everyone. A capture after the
split ended -> 409 `ORDER_EXPIRED` (refund it). While a split is OPEN the whole-order `POST /internal/orders/{id}/paid` returns 422
`ORDER_SPLIT`, `GET /internal/orders/{id}` carries `split: true`, and the customer `POST /api/orders/{id}/cancel` returns 422 `SPLIT_OPEN`.

Expiry: OPEN splits past the deadline -> EXPIRED, order CANCELLED, holds released, PAID shares refunded in full (one
`POST /internal/payments/orders/{orderId}/share-intents/refund` per order; owner split cancel uses the same call), `splitExpired`
per person with that person's `refundAmount`. The pending order expiry job skips orders with an OPEN split.

Visibility: participants with an ACCEPTED or PAID share may `GET /api/orders/{id}` and `GET /api/orders/{id}/vouchers`; the order
then has `shared: true` and `ownerDisplayName`. `GET /api/orders` lists those orders too (`shared: true`). Every `OrderResponse`
now carries `shared` (false for own orders) and `ownerDisplayName` (null for own orders). Only the owner may cancel.
`OrderResponse` (`GET /api/orders`, `GET /api/orders/{id}`) also carries `split` (boolean): true when an OrderSplit exists for the order (any status). Clients call `GET /api/orders/{id}/split` only when `split` is true, so non-split orders no longer cause 404s. `POST /api/payments/orders/{orderId}/intent` on a split order returns 409 `ORDER_IS_SPLIT` (pay shares through the split endpoints).

Events (order-events, tokens `splitInvited`, `splitShareDeclined`, `splitConsentCode`, `splitCompleted`, `splitExpired`): fields
`eventId, eventType, occurredAt, orderId, ownerId, ownerDisplayName, recipientId, recipientIds, participantDisplayName, shareId,
shareAmount, currency, totalAmount, deadlineAt, refundAmount`; `splitConsentCode` adds `payerId, payerDisplayName, consentCode,
codeExpiresAt`. `splitCompleted` and `splitExpired` are published once per person (recipientId set, recipientIds = [recipientId]) so nobody is notified twice.

### 16.8 Support cases (crm-service, RM-36)

A support case is opened on the customer's own order. There is no live chat. Cases are asynchronous message threads.
Status: `OPEN` (customer wrote last), `ANSWERED` (partner or admin wrote last), `CLOSED` (terminal, no more messages). Messages are append-only.

- Customer (JWT): `POST /api/me/support-cases` `{orderId, orderItemId?, subject (max 150), message (max 4000)}` -> 201 (404 if the order is not yours),
  or `{topic, subject, message}` without an order (`topic`: `GENERAL | BEFORE_ORDER | ACCESSIBILITY | BUSINESS`, no supplier, never visible to
  partners): both or neither of `orderId`/`topic` -> 400 `SUPPORT_ORDER_OR_TOPIC`, a 6th open case without an order -> 422 `SUPPORT_LIMIT`.
  `CaseResponse` has `topic` and `orderId` may be null; the `support-events` event carries `topic` too.
  `GET /api/me/support-cases`, `GET /api/me/support-cases/{id}` (with `messages`), `POST /api/me/support-cases/{id}/messages` `{body}`,
  `POST /api/me/support-cases/{id}/close`. Another customer's case is 404.
- Partner (`RESERVATION_READ` on the organization, else 403): `GET /api/partner/organizations/{orgId}/support-cases`, `GET .../{id}`,
  `POST .../{id}/messages` `{body}` (sets `ANSWERED`). Only cases whose item supplier is that organization are visible (others 404).
- Admin (ADMIN only, else 403): `GET /api/admin/support-cases?status=`, `GET .../{id}`, `POST .../{id}/messages`, `POST .../{id}/close`.
- Posting to a CLOSED case: 422 `CASE_CLOSED`.
- Public: `GET /api/support/capabilities` -> `{liveChat:false, channels:[], hours:null, decisionPending:true}` until the RM-06 operations playbook is decided.
- UI: web customer `/support` (plus "Destek talebi ac" on each order), partner `/partner/support`, admin `/admin/support`;
  mobile `support/index`, `support/[id]`, `support/new?orderId=` (entry points on the order detail and the profile tab).

### 16.9 Photos in publication requests (hotel-service, media phase 3, V13)

A publication request (INITIAL or CONTENT_CHANGE, section 16.1) can carry the hotel's PENDING photos, so one admin
decision covers the content and the photo set (HOTEL-PUBLICATION-CONTRACT.md section 5). Table
`hotel_publication_request_media(request_id, media_id, hotel_id, organization_id, created_at)`, RLS like
`hotel_publication_requests`, rows immutable (no UPDATE policy, delete only in service mode).

- `POST /api/hotels/{hotelId}/publication-requests` body gains optional `mediaIds: uuid[]` (null or empty: no photos).
  Errors: 400 `VALIDATION_ERROR` (more than 20, duplicates, null entries), 404 `MEDIA_NOT_FOUND` (`details.mediaId`;
  not a non-deleted photo of this hotel), 409 `MEDIA_NOT_PENDING` (`details.mediaId`, `details.reviewStatus`).
- Responses: the request view gains `mediaIds` (linked non-deleted photos by sort order); the partner history item and the
  admin list item gain `mediaCount`; the admin detail gains top-level `media` (MediaView list as in `.../media/mine`).
- Admin `APPROVE` / `APPROVE_AND_PUBLISH` approves every linked photo that is still PENDING (review APPROVED, scan CLEAN,
  one `hotel_media_decisions` row each). `REJECT` and withdraw leave photos PENDING so they can join the next request.
  To drop one bad photo the admin rejects it first with `POST /api/admin/hotel-media/{mediaId}/decisions`; photos decided
  that way are skipped by the cascade. Photos not attached to any request keep using the per-photo queue (16.5).
- UI: the partner submit panel lists PENDING photos as a checklist (all checked); the admin request detail shows the
  photos with thumbnails and a per-photo reject.

### 16.10 Inventory automation (2026-11-27, INVENTORY-AUTOMATION-CONTRACT.md)

Rules and timetables open future dates automatically; hand-made entries always win. Every generator is idempotent,
never creates past departures and runs after a save, on "apply" and daily (03:10 hotel, 03:20 bus, 03:30 flight,
Europe/Istanbul; `waylo.automation.enabled`, `waylo.automation.cron`; plus one catch-up run `waylo.automation.startup-delay-ms`, default 60000, after every start). Runs return
`{created, updated, skippedExisting, skippedManual, skippedPast}` (hotel adds `inventoryCreated`, `ratesCreated`,
`skippedUnpriced`).

**Hotel (hotel-service V14)** - guard `requireRoomManage` (partner managers, admin):
- `GET /api/hotels/{hotelId}/automation` -> `{inventoryRules, rateRules, coverage: [{roomTypeId, inventoryUntil, ratesUntil}]}`
- `PUT /api/hotels/{hotelId}/automation/inventory-rules/{roomTypeId}` `{defaultAllotment, horizonDays 30-730, active, expectedVersion?}`
- `POST /api/hotels/{hotelId}/automation/rate-rules` (201), `PUT .../rate-rules/{ruleId}`, `DELETE .../rate-rules/{ruleId}` (204, generated prices stay)
  body `{roomTypeId, ratePlanId, name, validFrom?, validTo? (both null = default rule), currency, baseOccupancy, baseAmount, weekendBaseAmount?, extraPersonAmount, reducedPersonAmount, active}`
- `POST /api/hotels/{hotelId}/automation/apply`, `POST .../automation/reset {roomTypeId?, from >= today, to, max 730 days}`
- Price per occupancy o with base b: `base + (o-b)*extra` above, `base - (b-o)*reduced` below; weekend base on Friday and Saturday nights; a season beats the default rule.
- `daily_inventory.source` / `daily_rates.source`: `MANUAL` (PUT /inventory, PUT /rates) or `RULE`; both appear in the inventory/rate responses.
- Errors: `OCCUPANCY_RULE`, `CURRENCY_MISMATCH`, `RULE_OVERLAP`, `INVALID_DATE_RANGE` (422), `ROOM_TYPE_INACTIVE`, `RATE_PLAN_INACTIVE`, 409 on a stale `expectedVersion`.

**Bus (bus-service V4)** - under `/api/bus-partner/organizations/{organizationId}`, guard `requireBusManager`:
- `GET /trip-schedules` (with `nextDepartures`, `generatedCount`), `POST /trip-schedules` (201), `PUT /trip-schedules/{id}`,
  `POST /trip-schedules/{id}/activate`, `POST /trip-schedules/{id}/deactivate`, `POST /trip-schedules/apply`
- body `{busId, code, currency, weekdays: ["MONDAY",...], departureTime "HH:mm", validFrom, validTo?, horizonDays 1-120, stops: [{terminalId, arrivalOffsetMinutes, departureOffsetMinutes}], fares: [{fromSeq, toSeq, price}]}`
- Departures go through the normal trip rules; an existing departure of the code (also CANCELLED) is never recreated; a departure earlier than now + 60 min is skipped. `TripResponse.scheduleId`.
- Errors: `SCHEDULE_CODE_TAKEN`, `INVALID_SCHEDULE`, plus `INVALID_STOPS`, `INVALID_FARES`, `INVALID_TERMINAL`, `BUS_INACTIVE`.

**Flight (flight-service V3)** - reads public, writes admin-only (`AdminWriteFilter`); the schedule list `GET /api/flights/schedules` is admin-only too (401/403, since 899f13b):
- `GET /api/flights/schedules` (with `nextFlights`), `POST /api/flights/schedules` (201), `PUT /api/flights/schedules/{id}`,
  `POST /api/flights/schedules/{id}/activate`, `POST /api/flights/schedules/{id}/deactivate`, `POST /api/flights/schedules/apply`
- body `{code ^[A-Z]{2}[0-9]{1,3}$, airline, departureAirportCode, arrivalAirportCode, weekdays, departureTime, durationMinutes 20-1200, validFrom, validTo?, horizonDays 1-120, cabins: [{seatType, price, fromRow, toRow, letters}]}`
- Flight number = code + yy + day of year (WD1 on 2026-11-27 = WD126331). Departures earlier than now + 3 h are skipped.
- `FlightCreatedEvent.cabins` (null for hand-made flights): flight-seat-inventory creates the missing seats (idempotent by eventId, existing seat numbers skipped).
- Errors: `SCHEDULE_CODE_TAKEN`, `INVALID_SCHEDULE`, `INVALID_CABINS`, `SAME_AIRPORT`, unknown airport (404).

**Web:** partner `/partner/automation` ("Otomatik takvim"), the calendar marks hand-typed days "Elle"; partner
`/partner/bus/trips` "Haftalik sefer planlari"; admin `/admin/flight-schedules` ("Ucus Planlari").
**Demo data:** `scripts/seed-demo.py` and `scripts/seed-bus-partner.py` create rules/schedules instead of rows. `scripts/seed-flight-network.py` creates the domestic flight network (about 100 daily departures, three airlines) through `POST /api/flights/schedules`; re-runs are idempotent by schedule code.
**Live test:** `scripts/test-schedules.py` (bus + flight schedules, RLS, seats from the event, cleanup).

### Hotel onboarding documents (hotel-service V16)

Two required documents: `TAX_CERTIFICATE` once per organization (`hotelId` must be empty) and `TOURISM_CERTIFICATE` once per hotel
(`hotelId` required, the hotel must belong to the organization, else 404). Partner endpoints use the `HOTEL_CREATE` guard of the
organization, so they work for a PENDING organization. Responses of the partner and admin endpoints are wrapped in `{success, data, message, timestamp}`.

| Method | Path | Notes |
|---|---|---|
| GET | `/api/partner/organizations/{orgId}/hotel-documents` | newest first: `{id, type, hotelId, hotelName, documentNumber, validUntil, status, rejectReason, fileName, contentType, sizeBytes, createdAt, reviewedAt}` |
| POST | `/api/partner/organizations/{orgId}/hotel-documents` | multipart `file`, `type`, `documentNumber` (1..100), `validUntil?` (yyyy-MM-dd), `hotelId?` -> 201. PDF, JPEG or PNG by magic bytes, max 10 MB. Upload again any time (old rows stay) |
| GET | `/api/partner/organizations/{orgId}/hotel-documents/{id}/file` | bytes with the stored content type, `Cache-Control: no-store` |
| GET | `/api/partner/organizations/{orgId}/hotel-documents/status` | `{complete, requirements: [{type, hotelId, hotelName, state, documentId, rejectReason}]}`: one TAX_CERTIFICATE entry plus one TOURISM_CERTIFICATE entry per non archived hotel. `state`: APPROVED, PENDING, EXPIRED, REJECTED, MISSING (expiry on the Europe/Istanbul date) |
| GET | `/api/admin/hotel-documents?status=PENDING\|APPROVED\|REJECTED` | ADMIN, default PENDING, oldest first, rows of the list plus `organizationId, organizationName, hotelCity` (name null when auth cannot answer) |
| GET | `/api/admin/hotels/without-certificate` | ADMIN, PUBLISHED hotels without an APPROVED unexpired TOURISM_CERTIFICATE: `[{hotelId, name, city, organizationId, organizationName, state}]` sorted by organizationName then name (organizationName null when auth cannot answer). `state` is `EXPIRED` when the hotel has APPROVED tourism certificates that all ended before today (Europe/Istanbul), else `MISSING`. EXPIRED hotels are also delisted from the public list, search, discover, detail, calendar, availability and new quotes (404 / `HOTEL_NOT_BOOKABLE`) until a new certificate is approved |
| GET | `/api/admin/hotel-documents/{id}/file` | ADMIN |
| POST | `/api/admin/hotel-documents/{id}/approve` | ADMIN |
| POST | `/api/admin/hotel-documents/{id}/reject` | ADMIN, `{reason}` 1..500 characters. Also for an APPROVED document ("Onayı geri al", sets `approvalRevokedAt`): without another approved unexpired one the hotel (tourism certificate) or every hotel of the organization (tax certificate) is delisted like an expired certificate, within the 30 s refresh of the delisting set; existing bookings stay |
| GET | `/api/admin/hotel-documents/number-usage?number=` | ADMIN, `[{organizationId, organizationName}]` of every TAX_CERTIFICATE with this number (spaces ignored). TAX_CERTIFICATE uploads need a valid VKN or T.C. kimlik number, else 400 `INVALID_TAX_NUMBER`. The admin list rows also carry `reviewedBy` and `approvalRevokedAt` |
| GET | `/api/hotels/{id}/tourism-certificate` | public, plain `{"number": "..."}` of the newest APPROVED unexpired certificate or `{"number": null}`; 404 for a hotel that is not public |

Errors: 400 `EMPTY_FILE`, 400 `INVALID_DOCUMENT`, 413 `FILE_TOO_LARGE`, 415 `UNSUPPORTED_FILE_TYPE`, 404 (unknown hotel or document),
409 `DOCUMENT_ALREADY_REVIEWED` (a reviewed document), 503 `STORAGE_UNAVAILABLE`.

**Publication gate:** the initial publication request (`POST /api/hotels/{id}/publication-requests`) and the admin decision that approves or
publishes it (`APPROVE`, `APPROVE_AND_PUBLISH`) answer 409 `DOCUMENTS_MISSING` unless the organization TAX_CERTIFICATE and the hotel
TOURISM_CERTIFICATE are APPROVED and unexpired. The organization check (`ORGANIZATION_NOT_ACTIVE`) stays first. Envelope:
`{"status":409,"error":"DOCUMENTS_MISSING","message":"Required documents are not approved: TAX_CERTIFICATE, TOURISM_CERTIFICATE","path":"...","timestamp":"...","details":{"missing":["TAX_CERTIFICATE","TOURISM_CERTIFICATE"]}}`.
PUBLISHED hotels are not touched and `POST /api/admin/hotels/{hotelId}/publication-status` is unchanged.

### Own sales, bulk prices, reports, channel keys (hotel-service V22, V23, D123 section 4)
All partner calls need the user token (gateway sets `X-User-Id`). `available = allotment - outOfService - held - confirmed - ownSold`;
`GET /api/hotels/{id}/inventory` rows now also carry `ownSold`.

| Method | Path | Notes |
|---|---|---|
| GET | `/api/hotels/{hotelId}/own-sales?from&to` | RESERVATION_READ. Own sales overlapping the range (also taken back ones, `cancelledAt` set). |
| POST | `/api/hotels/{hotelId}/own-sales` | RESERVATION_REDEEM (every hotel role incl. staff, D133/y6: the reception takes the phone). `{roomTypeId, checkIn, checkOut, rooms, guestName?, note?, guestPhone?, persons?, source?}`, at most 60 nights. Atomic over all nights; 422 `OWN_SALE_NO_ROOM` "Not enough free rooms on YYYY-MM-DD (free: n)" names the first missing night. 201. |
| POST | `/api/hotels/{hotelId}/own-sales/{saleId}/cancel` | ROOM_MANAGE. Take back, frees every night. 409 `OWN_SALE_ALREADY_CANCELLED`. |
| POST | `/api/hotels/{hotelId}/quick-room` | ROOM_MANAGE (D137 "Oda ekle"). `{name, rooms 1-10000, persons 1-20, nightPrice, breakfastIncluded, freeCancellationDaysBefore? (null = NON_REFUNDABLE), roomCode?, planCode?}`. One transaction through the existing services: room type (maxAdults = maxOccupancy = persons), one rate plan (BREAKFAST or ROOM_ONLY), allotment and price (occupancy = persons, hotel currency, else TRY) for today + 364 days. Codes from the name (Turkish letters turned, `_2`, `_3` when taken) unless given. Same errors as the single endpoints (LIMIT_REACHED, duplicate code, OCCUPANCY_RULE...); nothing is stored then. 201 `{roomTypeId, roomCode, ratePlanId, planCode, currency, from, to, nights}`. |
| POST | `/api/partner/organizations/{orgId}/hotel-bulk-prices/preview` | ROOM_MANAGE on every listed hotel of the org. Body `{hotelIds, roomTypeIds[], ratePlanIds[], from, to, weekdays[1..7], action SET/PERCENT_UP/PERCENT_DOWN/AMOUNT_UP/AMOUNT_DOWN, value, rounding 0/1/5/10/50}` (empty lists = all). Returns `{nights, rows, unchanged, oldMin, oldMax, newMin, newMax, currencies, warnings[{code,message}], applicable}`. Only existing prices change. |
| POST | `/api/partner/organizations/{orgId}/hotel-bulk-prices` | Apply, same body. 422 `BULK_PRICE_NOT_APPLICABLE`. 201 with the stored operation (the single audit entry). Changed rows become MANUAL. |
| GET | `/api/partner/organizations/{orgId}/hotel-bulk-prices` | Last 20 operations whose hotels the caller may manage. |
| POST | `/api/partner/organizations/{orgId}/hotel-bulk-prices/{operationId}/undo` | Restores old amounts and sources of the whole operation. 409 `BULK_PRICE_CHANGED_SINCE` with `nights[{hotelId,roomTypeId,ratePlanId,stayDate}]` when any row changed since (nothing restored); 409 `BULK_PRICE_ALREADY_UNDONE`. |
| GET | `/api/partner/organizations/{orgId}/hotel-reports?month=YYYY-MM[&hotelId]` | One hotel (ROOM_MANAGE) or every hotel of the org the caller may manage. Stored rows only; amounts are what the guest paid on Waylo before commission (`guestPaid*`, per currency). |
| GET | `/api/partner/organizations/{orgId}/hotel-reports/outlook?days=1..90[&hotelId]` | D137, same scope. From today (Istanbul): per hotel `{hotelId, name, availableNights, wayloNights, ownNights, occupancyPercent, revenue[{currency, amount}], closed[{from, to, nights, reason NO_PRICE\|NO_ROOMS}]}`. A night is for sale when an active room type has rooms, is not stop-sell and has a price of an active plan; stop-sell nights are the owner's choice and not listed. |
| GET | `/api/partner/organizations/{orgId}/hotel-reports/csv?month[&hotelId]` | `text/csv`, UTF-8 BOM, `;`, decimal comma, formula column. |
| GET/POST | `/api/partner/organizations/{orgId}/channel-keys` | Organization owner (HOTEL_CREATE check). POST `{name, permissions[]}` answers 201 `{key, secret}`; `secret` appears only here (`Cache-Control: no-store`). |
| POST | `/api/partner/organizations/{orgId}/channel-keys/{keyId}/revoke` | Revoke, idempotent. |
| * | `/api/channel/v1/**` | Channel API with `X-Api-Key`, see docs/CHANNEL-API.md. |

### Account language (auth-service V17, DECISIONS-3112 9.3)
- `GET /api/me` answers `language`: `"tr"`, `"en"` or `null` (never chosen, mails go out in Turkish).
- `PUT /api/me/language` `{ "language": "tr" | "en" }` stores the signed-in user's choice; 400 for any other value. Web and app send it when
  a signed-in user chooses a language, and once after sign-in when the device has a stored choice and the account has none.
- `POST /api/auth/register` accepts an optional `language` (the device's stored choice), so the first mail already fits.
- `GET /internal/users/{id}/language` (X-Service-Token, caller notification-service) answers `{ userId, language }`.

### Company invoice and group requests (DECISIONS-3112-CONTRACT 7, package-booking V35, crm V12)
**Invoice of an order (package-booking-service).** `GET /api/orders/{id}/invoice` (owner) gives `{orderId, kind: PERSONAL|COMPANY,
title, taxOffice, taxNumber, address, email, locked}`; no stored row reads as PERSONAL. `PUT /api/orders/{id}/invoice` (owner, order
PENDING only, else 422 `INVOICE_LOCKED`) body `{kind, title, taxOffice, taxNumber, address, email, saveForNext}`; taxNumber is 10 digits
(VKN checksum, company) or 11 digits (TCKN checksum, sole trader); a wrong field is 422 `INVOICE_INVALID` with `details.field`. The row is
a snapshot: later profile changes never touch it. `GET|DELETE /api/orders/invoice-profile`: the saved company data (data null if none).
**Company customers (COMPANY-CUSTOMERS-CONTRACT 2 and 3, package-booking V46, V47).** `PUT /api/orders/invoice-profile`
`{title, taxOffice, taxNumber, address, email, accountingEmail}` ("Şirket bilgilerim"); the profile response adds `lastKind`
(PERSONAL|COMPANY, the kind used last, null read as COMPANY) and `accountingEmail`. `GET /api/orders/me/statement?from&to&by=PURCHASE|TRAVEL[&format=csv]`
(own paid orders, a split order as the caller's paid shares, at most 366 days, CSV UTF-8 with BOM, semicolons, formula cells
escaped). `GET|PUT /api/orders/{id}/cost-code` `{costCode}` (owner, at most 40, blank clears, before and after paying).
`POST /api/orders/{id}/send-to-accounting` (no body; owner, paid order, stored accounting address, 5 per Istanbul day, 409
`ACCOUNTING_SEND_LIMIT`): writes `order-events` ORDER_DOCUMENT_ACCOUNTING (OrderPaidEvent + recipientEmail), notification mails it.
`GET /api/partner/organizations/{orgId}/order-items/{itemId}/invoice` (RESERVATION_READ, paid orders with the org's own item, else 404).
`GET /internal/orders/{id}/invoice` (notification-service, order mail). The hosted payment billing endpoint is unchanged.
**Group requests (crm-service, signed-in customers).** `POST|GET /api/me/group-requests`, `GET /api/me/group-requests/{id}`,
`POST /api/me/group-requests/{id}/accept|decline` body `{offerId}` (idempotent; 409 `GROUP_OFFER_EXPIRED`, `GROUP_OFFER_REPLACED`,
`GROUP_OFFER_CLOSED`; moves no money). Passenger list of an ACCEPTED request: `GET|POST|DELETE /api/me/group-requests/{id}/passengers`,
POST body `{contentBase64 | text, dryRun}` (UTF-8 or Windows-1254; comma, semicolon or tab) answers `{rows:[{line, ok, errors,
passenger}], fileErrors, saved, count}` and stores nothing when a row is wrong; rows are AES-GCM encrypted (WAYLO_CRM_PASSENGER_KEY,
503 `GROUP_PASSENGERS_UNAVAILABLE` without it), screens get masked values, deleted after last travel day + 30 days.
`GET /api/me/group-requests/passenger-template` (CSV). `POST /api/customers/me/travellers/import` fills Yolcularım up to 20.
**Operations (ADMIN).** `GET /api/admin/group-requests[?status=]`, `GET .../waiting` `{count, oldestAt}`, `GET .../{id}`,
`POST .../{id}/review`, `PUT .../{id}/note`, `POST .../{id}/offers` `{lines:[{description, quantity, unitPrice (VAT incl.), vatRate}],
validUntil, conditions}`, `POST .../{id}/close`, `GET|POST .../{id}/passengers`, `GET .../{id}/passengers.csv` (formula cells
escaped). Mails: topic `group-request-events` (RECEIVED, OFFERED, ACCEPTED, DECLINED, EXPIRED, CLOSED).
**Purchasing file (COMPANY-CUSTOMERS-CONTRACT 1).** Create body also takes `institution {title, taxOffice, taxNumber, phone}` and
`ageGroups {infants, kids3to6, kids7to12, kids13to17, seniors, girls, boys, leaders}` (all optional). Offer body: lines take
`accommodationTaxRate` (0..10), plus `details {hotelName, hotelStars, transportCompany, programme, included, excluded,
cancellationTerms, changeTerms, paymentMethods[HAVALE|KART|VADE|KAPORA], paymentTerms, contactPerson, signing}`. Responses add
`offer.versionNo`, `offer.details`, `offer.sums {base, vat[{rate, base, amount}], vatTotal, accommodationTax, total, people,
perPerson}`, `previousOffers`, `messages`, `waitingForUs`, `institution`, `ageGroups`, `people`. Each `offer.lines[]` also carries
`base`, `vat` and `accommodationTax` (w1-operasyon-4, same rule as the sums: taxes rounded per line, base = amount - taxes), so
the lines add up to `sums.base`, `sums.vat[].base` and the taxes to the kuruş; the OFFERED event lines carry them too. Accept needs `offerId` (422
`GROUP_REQUEST_INVALID` without, checked before the ownership; nothing about the request is told).
`POST /api/me/group-requests/{id}/messages` `{kind: QUESTION|CHANGE|ANSWER, body, offerId}` and
`POST /api/admin/group-requests/{id}/messages` `{kind: ANSWER|OPS_QUESTION, body}` (mail MESSAGE). The OFFERED event carries `offer`
(lines, sums, validity) and the mail prints it. Unanswered customer messages count in `.../waiting`.
