# HOTEL-EARNINGS-0150: "Otel otel" month end per hotel (D150, 01.01.2027)

Asked by Tolga (s6, chain with 5 hotels, `notes/feedback/2027-01-01/s6-otel-zinciri-3.md`, problems 1 and 2).

## Decision: who asks whom

payment-service owns the money rows (escrow items), package-booking owns the hotel of an item. The suggested way was
"package-booking asks payment for the money of its items". Chosen instead: **payment asks package-booking for the hotel of
its items**, because

- the total must equal Kazançlar of the same month, and Kazançlar is built from `EscrowItemRepository.findForSupplier`
  (UTC days of `heldAt`). Reading the very same rows with the very same sums (`sum`, `withheld`, `effectiveWithholding`) makes
  the equality true by construction; package-booking would first have to guess which of its items payment counts in a month;
- the hotel filter and the hotel name on Kazançlar need the same lookup in payment anyway;
- no new allow-list entry and no new service key: payment already calls package-booking `/internal/orders`
  (`OrderClient`, allow list `callers: [payment-service, ...]`, `PAYMENT_SERVICE` key in both compose files).

No money is copied, no migration, nothing is rounded again: every amount is a sum of stored 2-decimal escrow values.

## Internal call

`POST package-booking /internal/orders/item-hotels` body `{"itemIds":[...]}` (at most 1000, payment chunks), answer
`[{orderItemId, supplierOrganizationId, hotelId, hotelName, nights}]`. `hotelName` is the first part of the item description
(same rule as D148 `WRONG_HOTEL`), `nights` = (check-out - check-in) x rooms, null for other verticals. Unknown ids are left
out. Payment counts a row under a hotel only when the item's supplier is the company of the escrow row.

## Endpoints (payment-service, gateway `/api/partner/organizations/*/earnings/**`)

| Endpoint | Guard | G | C | R | Otel personeli | Otel müdürü / otel sahibi | O |
|---|---|---|---|---|---|---|---|
| GET `/earnings/by-hotel?month=YYYY-MM` | FINANCE_READ; organization wide: every hotel; HOTEL_* : only `hotelIds` of the grant (none: 403 `HOTEL_SCOPED`, auth before D148: 403) | 401 | 403 | 403 | 403 | own hotels only, total = sum of those | ok, all hotels |
| GET `/earnings/by-hotel.csv?month=` | same | 401 | 403 | 403 | 403 | own hotels | ok |
| GET `/earnings?from&to&hotelId=` | as before (organization wide only, D148); `hotelId` narrows rows and totals; rows carry `hotelId`, `hotelName` | 401 | 403 | 403 | 403 | 403 | ok |

Bank account, balance and payouts stay organization wide only (D148, `PayoutAccess`).

## Numbers of a row (hotel x currency) and of the total row

| Column | Rule | Kazançlar |
|---|---|---|
| Satılan gece | room nights of the items not refunded | |
| Konukların ödediği (brüt) | `grossAmount` of the items not refunded | Brüt of the rows |
| Komisyon | `commissionAmount` of the items not refunded | deductions line |
| Stopaj | `effectiveWithholding` of the items not refunded (0 once reversed, 0 for an exempt company) | "Stopaj" total |
| Net (işletmenize) | HELD + RELEASED `supplierAmount`, open ticket and TICKETING left out | Bekleyen + Serbest bırakılan |
| İade edilen | REFUNDED `supplierAmount` | İade edilen |

The month is the UTC days 1..last of `heldAt`, exactly the Kazançlar range with those dates. Items whose hotel is not known
(e.g. package-booking has no hotel on an old item) stay in the owner's table as "Otel bilgisi yok", so the total still
equals Kazançlar; a hotel-scoped caller never sees them.

If package-booking is down: `/by-hotel` and a filtered `/earnings` fail (503), the unfiltered Kazançlar shows its rows
without hotel names.

## Screens

- `/partner/reports`: the gate of Kazançlar (`canViewFinance`): Otel personeli sees "Erişim yok", no request is sent. The
  section "Otel otel" under the month report follows the chosen month, with "CSV indir" of the same table.
- `/partner/earnings`: hotel name next to the row, "Otel" filter for the owner of a hotel company with more than one hotel,
  an "Otel" column in the CSV when rows have a hotel.

Tests: `HotelEarningsTest` (Tolga's February, partial refund, exempt company, cancelled night kept, scope, other company's
item, CSV), `InternalItemHotelsControllerTest`, `frontend/test/hotel-earnings.test.mjs`.

## D148 on the screen (hog 01.01.2027, instead of the otel-panel lane)

- `canViewCompanyMoney` (ORGANIZATION_OWNER, any number of hotels): Kazançlar in the menu, the bank account checks on the
  start page ("Sizi bekleyenler", bank review note). HOTEL_OWNER / HOTEL_MANAGER: no Kazançlar in the menu, no bank
  account request; a typed `/partner/earnings` shows "Erişim yok: kazanç ve banka hesabını yalnız işletmenin sahibi görür."
  with a link to Raporlar. Payouts and bank account live on the Kazançlar page only. There is no balance card on the start
  page today, so nothing to hide there.
- A user without a company reads under "Henüz bir işletmeniz yok" also: "Bir işletmede çalışıyorsanız yetkiyi işletmenin
  sahibi verir, ona bu e-posta adresini söyleyin: <his address>".
