# SEAT-MAP-CONTRACT (D107)

Internal (Waylo inventory) flight offers show a top-down cabin seat map instead of a row of seat chips. Duffel offers have no seat map.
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
