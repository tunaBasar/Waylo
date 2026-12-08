# Trip planner contract (mobile, night shift 2026-11-29, board 33 B)

User direction 2026-11-27 (PRODUCT-DISCUSSION-NOTES.md, section B): the app opens with "Hadi, tatil yapmak istediğin
şehri seç"; after the city it lists hotels with free rooms in the coming days (photo, stars, score, real nightly
"from" price, paged); the user picks a hotel and the days on a calendar, then an offer; then "Ne ile yolculuk yapmak
istersiniz?" (Uçak, Otobüs, Araç kirala, Kendim gideceğim); the stay dates and cities pre-fill the transport search
(outbound on check-in day to the hotel city, return on check-out day); then "Araç kiralamak ister misiniz?" (cars in the
hotel city for the stay); then the normal cart and one payment with one QR per item.

Backend used (all exist, see SEARCH-DISCOVERY-CONTRACT.md and API-DOCS.md): `GET /api/hotels/cities`,
`GET /api/hotels/discover`, `GET /api/hotels/{id}/calendar`, the existing hotel availability/quote calls,
`GET /api/airports/search`, flight search, `GET /api/bus-terminals?q=`, bus trip search, `GET /api/car-branches?q=`,
car offers, cart. No new backend in this contract.

## 1. Routes and entry
- New tab screen `src/app/(tabs)/plan.tsx`, the landing screen: `src/app/index.tsx` redirects to `/(tabs)/plan`.
  The bottom bar item "Arama" covers `plan` as well as hotels/flights/cars/bus (update `bottomBarMap.ts` + its test).
  `plan` is not a separate bottom bar item. ModeTabs (Otel/Uçuş/Araç/Otobüs) stays on the classic search tabs and is
  also shown on the plan screen under the planner card ("Sadece otel, uçuş, araç veya otobüs aramak için").
- Step 1 (plan tab): headline "Hadi, tatil yapmak istediğin şehri seç"; PlaceField label **"Tatil şehri"** (hotel
  cities, required, distinct label so tests never confuse it with the hotel tab's "Şehir"); adults Stepper (default
  2, 1..10); button "Otelleri göster".
- Step 2 (same tab screen, like the hotels tab results state): AppHeader stack variant title "{city} otelleri",
  mono subtitle "Önümüzdeki 30 gün · N yetişkin"; sort chips Fiyat / Puan / Yıldız (`sort=price|rating|stars`);
  cards from `/api/hotels/discover` (cover or PhotoFallback, stars, score chip only when `scoreText` gives text,
  name, city, "Gecelik {fromPrice}'den başlayan" and "En uygun gece: {fromDate dd.MM}" and "{availableNights} müsait
  gece"); paging with `X-Total-Count` and a "Daha fazla otel" button (size 10); empty state "Önümüzdeki 30 günde bu
  şehirde boş oda bulunamadı." Back returns to step 1 with the values kept.
- `src/app/plan/hotel/[id].tsx` (stack): AppHeader with the hotel name; HotelGallery; a month calendar from
  `/api/hotels/{id}/calendar` (from today, 60 days, the plan's adults): each day cell shows the day number and, when
  available, the compact nightly price (e.g. "1.250"); unavailable days are disabled. Tap = check-in, second tap =
  check-out (must be later; every night of the range must be available, else the field error "Seçtiğiniz aralıkta
  müsait olmayan gece var."); a summary row "dd.MM.yyyy - dd.MM.yyyy · N gece". Then the offers for exactly that stay
  via the existing availability call (same offer cards and createQuote flow as `hotel/[id].tsx`; reuse its pieces, do
  not duplicate pricing). Day cells are at least 44 pt, accessibilityLabel "12 Aralık, 1.250 TL" / "12 Aralık, dolu".
- Quote: the existing `/quote/[id]` screen. In plan mode (the plan context has an active plan for this hotel) its
  "Sepete ekle" success leads to `/plan/transport` (button "Devam: ulaşım" next to the success text); outside plan mode
  nothing changes.

## 2. Plan state
`src/features/plan/PlanContext.tsx`: in-memory React context in the root layout (never persisted; it holds no personal
data): `{ city, adults, hotel?: { id, name, city }, checkIn?, checkOut?, transport?: 'FLIGHT' | 'BUS' | 'CAR' |
'SELF' }`, `startPlan`, `setStay`, `setTransport`, `clearPlan`. Progress is derived from the cart (an item of that
vertical with the plan's dates/route is "done"), not from callbacks. Pure helpers (date range validation over the
calendar days, cart progress, query builders) in `src/features/plan/*.ts` with jest tests.

## 3. Transport step `src/app/plan/transport.tsx`
- "Ne ile yolculuk yapmak istersiniz?" four big options (44 pt+, icon + text): Uçak, Otobüs, Araç kirala, Kendim
  gideceğim. A small summary of the stay above.
- **Uçak**: "Nereden?" PlaceField (airports). Destination: the airports whose folded city equals the folded hotel city
  (from `/api/airports/search?q={hotel city}`); exactly one -> preselected, several -> chips, none -> a PlaceField
  "Nereye?". Two sections: "Gidiş · {checkIn dd.MM}" (origin -> destination on check-in day) and "Dönüş · {checkOut
  dd.MM}" (reverse on check-out day), each a list from the existing flight search with "Önceki gün" / "Sonraki gün"
  buttons that move only that section's date. Choosing a flight opens the existing `/flight/[id]` flow (passengers,
  "Sepete ekle"); back returns here and the section shows "Sepette" when the cart has that flight.
- **Otobüs**: "Nereden?" PlaceField (bus cities); destination = hotel city (must exist as a terminal city, else
  "Bu şehre otobüs seferi yok."); "Gidiş" and "Dönüş" open the bus tab with the existing return-query format
  (`buildBusReturn` in `src/features/returnState.ts`: from, to, date) so the existing seat picker is reused; the bus
  tab shows a small banner "Tatil planına dön" (only while a plan is active) that navigates back to
  `/plan/transport`.
- **Araç kirala**: goes to `/plan/car` (the car is the transport).
- **Kendim gideceğim**: goes to `/plan/car`.
- A "Devam" button leads to `/plan/car` (for Araç kirala the car step is the transport step).

## 4. Car step `src/app/plan/car.tsx`
"Araç kiralamak ister misiniz?" with "Evet" / "Hayır, sepete git". Evet: branches of the hotel city
(`/api/car-branches?q={hotel city}`); one -> preselected, several -> a list; pickup = check-in day 12:00, return =
check-out day 10:00 (editable with the existing date-time fields; the 2-hour lead rule and driver age as on the cars
tab); offers from the existing car offer call with the existing "Sepete ekle" (the driving licence gate of
DRIVER-LICENCE-CONTRACT.md applies at order time and its error text is shown). Then "Sepete git" -> `/cart`.

## 5. Rules
- Same theme, components and accessibility rules as mobile/REDESIGN-CONTRACT.md (rev 2). No invented data: every
  price, date, count comes from the API; empty states are honest.
- Guests can browse every step; actions that need an account use the existing guest gate (setReturnTo + login) and
  the plan context survives the login detour (it is in memory).
- Keep every existing screen working exactly (classic hotel/flight/bus/car tabs, e2e flow). Update
  `mobile/e2e/mobile-web.spec.ts` so the classic flow starts at `/hotels` (the landing is now the planner) and add a
  planner smoke step (open `/`, pick a city from the list, see discover cards).

## 6. Web (customer site, added 03:40)
The same flow on the web customer site (frontend/, ASCII-Turkish texts in the style of the edited files): the customer
home page shows the planner card first ("Hadi, tatil yapmak istedigin sehri sec", city typeahead from the existing
PlaceTypeahead component, adults stepper, "Otelleri goster"); `/plan?city=..&adults=..` discover results (cards with
cover, stars, score, "Gecelik ... 'den baslayan", best night, available nights, sort Fiyat/Puan/Yildiz, paging with
X-Total-Count); `/plan/hotel/[id]` with a two-month calendar (price per available day, range selection with the same
rules and error text), then the offers of that stay through the existing availability call and the existing quote /
cart flow; `/plan/transport` (Ucak / Otobus / Arac kirala / Kendim gidecegim; flights for both legs with day shift
buttons, bus via the existing bus search prefilled, car step) and `/plan/car`; plan state in sessionStorage (no
personal data) so a reload keeps the plan; desktop layout two columns (calendar + summary), mobile widths one column.
