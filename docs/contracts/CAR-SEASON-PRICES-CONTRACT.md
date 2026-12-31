# Season prices for rental cars (D125, 01.01.2027)

Why: the rental company in the persona rounds (s2, 31.12. and 01.01.) says it twice as its first wish: "without season prices I do not
move from Excel". Hotels have seasons since HOTEL pricing, cars have one daily price per branch, category and transmission.
Additive only: a company without a season keeps exactly today's prices, screens and answers.

## 1. Rule (car-rental-service only computes it)
- A season belongs to one rate (branch, category, transmission): optional name (max 60), `validFrom`, `validTo` (both days included),
  `dailyRate` > 0 in the currency of the rate.
- Two seasons of the same rate never overlap: 422 `SEASON_OVERLAP` with the dates of the other one. `validTo` < `validFrom`: 422
  `INVALID_SEASON_RANGE`. A season may start in the past, its end not (422 `SEASON_IN_PAST`), at most 60 seasons per rate.
- Price of a rental: the rental is charged in 24 hour days as today (`RentalRules`, ceil, at least 1). Day i (0-based) starts at
  pickup + i x 24 h, and its calendar day in Europe/Istanbul decides: the season that contains this day, else the default daily
  price. Total = sum of the days + one-way fee as today. No rounding of a sum, the prices have two decimals.
- Deposit, km limit, extra km, ages stay on the rate. A change of a season never touches an existing hold or rental: they keep their
  total. The hold computes the price again on the server as today, a different total than the offer is refused as today.
- The offer is found by the same search as today. Sorting and price filters use the total.

## 2. Data
- V15 `category_rate_seasons` (id, rate_id FK on delete cascade, organization_id, name, valid_from, valid_to, daily_rate, version,
  created_at, updated_at), row level security like `category_rates`, exclusion or a check under a lock on the rate row against
  overlaps by two parallel requests (prove it on a real PostgreSQL).
- `rentals`: new nullable column `price_lines` (json): `[{"days": 3, "dailyRate": 1200.00, "season": null}, {"days": 2, "dailyRate":
  1500.00, "season": "Yaz"}]` in rental order, equal neighbours joined. Old rentals: null, screens show today's line.

## 3. API
- Partner: `GET|POST /api/partner/cars/rates/{rateId}/seasons`, `PUT|DELETE .../{seasonId}` (follow the existing path style and
  permissions of the rates), and `POST /api/partner/cars/rates/seasons/bulk`: several rates or all rates of a branch or of the company, one
  date range, name, action `PERCENT` (-90 to 300) or `PRICE`, rounding to 1, 5, 10 or 50. Preview flag: answers the new daily price per
  rate and the conflicts, nothing stored. Applying is all or nothing.
- Offers, holds, rentals (customer, partner, internal): `priceLines` next to the existing fields. `dailyRate` = total of the days / days,
  two decimals HALF_UP, for display ("ortalama") when there is more than one line, else the one price. `totalAmount` stays the truth.
  Clients never multiply.

## 4. Screens
- Partner web "Fiyatlar": the rates as a list (branch, category, transmission, daily price, seasons as short lines), one form open at a
  time instead of many empty forms under each other. Per rate "Sezon fiyatı ekle". Above the list "Tüm fiyatlara sezon uygula" (bulk with
  preview). Past seasons folded.
- Customer web and app (offer card, planner, cart, order, booking document): one line stays as today. With more than one price: the total
  as today, "günlük ortalama ₺1.320,00", and under it "3 gün ₺1.200,00, 2 gün ₺1.500,00". English through t().
- The extra-day note ("bir gün daha") uses the price of the last day, from the server's lines.

## 5. Tests
Rules: borders of a season (first and last day, pickup 23:30, return after midnight, a rental over two seasons and the default), no season
= the same numbers as before (existing tests unchanged), overlap, parallel creation. Offer = hold = order = document. Live script
`scripts/test-car-season-prices.py` with own company and clean-up, denge.py at the end. API-DOCS.md.
