# AUTHZ-0101: rights of the endpoints added on the night of 31.12.2026 to 01.01.2027

Scope: every mapping added in `git diff 02d010d4..master` on `*Controller*.java`, plus what is waiting in the worktrees
(status 01.01.2027 03:45). Each row was checked in the code (controller, service guard, auth-service `AccessService`) and
is probed live by `scripts/test-authz-0101.py`.

Callers: **G** not signed in, **C** another customer, **R** owner of another company of the same kind, **S** employee of
the same company (Çalışan = ORGANIZATION_STAFF, Otel personeli = HOTEL_STAFF), **O** owner (or the customer who owns the
row, or the admin for admin paths). Values: 401, 403, 404 (refused, nothing of the row named), ok (200/201/204, or 404 on
a random id after the guard passed), pub (public on purpose).

## Edge (gateway and services)

| Check | Result | Where |
|---|---|---|
| X-User-Id, X-User-Email, X-User-Role, X-Internal-Token, X-Service-Token from outside | stripped on every request, identity comes only from the verified JWT | `JwtAuthenticationFilter.SPOOFED_HEADERS` |
| `/internal/**` from outside | no gateway route matches `/internal` (routes are an allow list of `Path=` entries), so 404 | `api-gateway/application.yml` |
| `/internal/**` inside | fail closed: signed X-Service-Token plus caller allow list per route | `service-auth-common ServiceAuthFilter` (`INTERNAL_DEFAULT`), `scripts/check-service-auth-callers.py` |
| Service ports | dev compose binds all services to 127.0.0.1, only gateway 8080 and frontend 3000 are open | `docker-compose.yml` |
| Public GET with a bad token | forwarded anonymous, never with the bad identity | `processPublicGetWithOptionalIdentity` |

## Endpoints on master

| Endpoint | Guard | G | C | R | S | O | Personal data |
|---|---|---|---|---|---|---|---|
| auth GET `/internal/organizations?ids=` | service token | 404 | 404 | 404 | 404 | 404 | name, status, type only |
| auth GET `/api/me/closing` | own X-User-Id | 401 | own only | own only | own only | ok | none |
| bus GET `/boarding/trips`, GET `/trips/{t}/boarding`, PUT `/tickets/{id}/boarding`, PUT `/bookings/{id}/boarding` | `requireBoarding` (BUS_MANAGE or RESERVATION_REDEEM), row `own(orgId)` | 401 | 403 | 403 | ok (scans) | ok | names and seat, no identity number |
| bus POST `/internal/bus-bookings/{id}/arrived` | service token | 404 | 404 | 404 | 404 | 404 | none |
| bus GET `/trips/lines`, `/trips?ids=` and `/bookings/page` | `requireBusDesk` / `requireBusManager` | 401 | 403 | 403 | ok (desk) | ok | identity numbers masked in the paged list (manifest keeps them) |
| car `/rates/seasons`, `/seasons/bulk`, `/{rate}/seasons(/{s})` GET POST PUT DELETE | `requireFleetManager` (owner only), rate and season of the org, bulk rateIds checked against the org | 401 | 403 | 403 | 403 (prices stay with the owner) | ok | none |
| car GET `/rentals/page` | `requireRentalDesk` | 401 | 403 | 403 | ok | ok | driver phone (the desk calls the driver) |
| car POST `/rentals/{id}/pickup/photos` | `requireRentalDesk`, rental of the org | 401 | 403 | 403 | ok | ok | none |
| crm POST `/internal/customers/phones` | service token (CrmAccessFilter + ServiceAuthFilter), at most 200 ids | 404 | 404 | 404 | 404 | 404 | phone, toString masks it |
| crm POST `/api/me/group-requests/{id}/messages` | `own(customer)` | 401 | 404 | 404 | 404 | ok | none |
| crm POST `/api/admin/group-requests/{id}/messages`, GET `/api/admin/group-requests?page=` | admin role | 401 | 403 | 403 | 403 | ok (admin) | contact of the group, admin only |
| crm support photos: POST/GET partner `/support-cases/{id}/photos(/{p})` | RESERVATION_READ on the org, case of the org | 401 | 403 | 403 | ok | ok | photo bytes, nosniff, private cache |
| crm GET `/api/me/support-cases/{id}/photos/{p}` | own case, only photos of sent messages | 401 | 404 | 404 | 404 | ok | as above |
| crm admin `/support-cases/disputes-waiting`, `/{id}/company-question`, `/{id}/outcome`, `/{id}/photos/{p}`, `?page=` | admin role | 401 | 403 | 403 | 403 | ok (admin) | internal notes never reach customer or company |
| hotel GET `/api/hotels/{id}/operator` | public for a published hotel, else organization read | pub | pub | pub | pub | ok | company name only (legal operator line) |
| hotel own sales PUT `/{sale}`, GET, POST | RESERVATION_REDEEM / RESERVATION_READ of the hotel | 401 | 403 | 403 | ok (reception) | ok | guest name |
| notification GET `/api/notifications?page=&status=&open=` | admin role | 401 | 403 | 403 | 403 | ok (admin) | recipient address, admin only |
| booking GET `/api/partner/organizations/{org}/hotel-arrivals` | RESERVATION_READ, query scoped to org and hotel | 401 | 403 | 403 | ok | ok | guest names and room guests, no amount, no phone |
| booking GET `/api/admin/orders/{id}/car-returns` | admin role | 401 | 403 | 403 | 403 | ok (admin) | none |
| booking date change GET/POST `/orders/{o}/items/{i}/date-change`, GET `/orders/date-changes`, POST `/{id}/complete`, `/{id}/keep` | own order, own change, the new order must be the customer's too | 401 | 404 | 404 | 404 | ok | none |
| booking `/internal/user-business/{u}`, `/{u}/close-unpaid` | service token | 404 | 404 | 404 | 404 | 404 | counts only |
| booking DELETE `/api/orders/{id}/legal-acceptance` | `authorize(order or share)` before any change | 401 | 404 | 404 | 404 | ok | none |
| booking PUT `/api/orders/invoice-profile`, GET `/orders/me/statement`, GET/PUT `/orders/{id}/cost-code`, POST `/orders/{id}/send-to-accounting` | own X-User-Id, order of the customer | 401 | 404 | 404 | 404 | ok | own billing data only |
| booking special requests PUT `/orders/{o}/items/{i}/special-request`, GET `/orders/{o}/special-requests` | own order | 401 | 404 | 404 | 404 | ok | request text (may be health) to the owner |
| booking GET `/partner/.../special-requests`, POST `/{item}/answer` | RESERVATION_READ / RESERVATION_REDEEM, rows of the org, only paid orders | 401 | 403 | 403 | ok (reception answers) | ok | request text goes only to the company of the item, only after payment |
| booking GET `/api/tours/places` | public | pub | pub | pub | pub | pub | none |
| booking POST `/partner/.../tours/{id}/departures/{d}/go` | TOUR_MANAGE (owner), tour of the org | 401 | 403 | 403 | 403 | ok | none |
| booking GET `/api/admin/tours/departures/min-decisions` | admin role | 401 | 403 | 403 | 403 | ok (admin) | none |
| payment GET `/api/admin/month-end(.csv, /detail, /waiting)` | `PayoutAccess.requireAdmin` | 401 | 403 | 403 | 403 | ok (admin) | IBAN not in the statement |
| payment POST `/api/admin/payment-reconciliation/{id}/notes` | admin role | 401 | 403 | 403 | 403 | ok (admin) | author name |
| pricing POST `/api/pricing/promo-check` | signed in (POST is not public at the gateway) | 401 | ok | ok | ok | ok | none |

Admin paths and spoofing: a customer token with `X-User-Role: ADMIN` or `X-User-Id: <owner>` is refused (the gateway
overwrites both), probed for month-end, notifications and seasons.

## Waiting in worktrees (not on master)

| Worktree | Endpoint | Finding |
|---|---|---|
| waylo-wt-musteri | PUT `/api/bus-partner/organizations/{org}/seat-blocks/{b}/boarding` | ok: `requireBoarding`, block of the org, trip of the org |
| waylo-wt-fiyat | `/internal/closed-accounts` | ok: under `/internal`, service token |
| waylo-wt-istek | GET `/api/place-aliases` (public place box) | **gap**: routed in `application.yml` but missing in `JwtAuthenticationFilter.isPublicCatalogBrowsePath`, so a guest gets 401 on a public search box. Told the owner (via hog). |
| waylo-wt-panel | own sales PUT | ok: RESERVATION_REDEEM |

## D148: one hotel of a chain (01.01.2027)

Before: RESERVATION_READ and RESERVATION_REDEEM were organization wide, so a HOTEL_STAFF or HOTEL_MANAGER of hotel A read
and redeemed the bookings of hotel B of the same company. Now:

| Part | Rule |
|---|---|
| auth `GET /internal/access` | the answer also carries `allHotels` and `hotelIds`: the hotels of the grants that allow the permission. `allHotels` true for an organization grant (ORGANIZATION_OWNER, ORGANIZATION_STAFF), else `hotelIds` of the HOTEL scoped grants (HOTEL_OWNER, HOTEL_MANAGER, HOTEL_STAFF) |
| old answers | `allHotels` missing (auth before D148): organization wide only without any HOTEL_* role, so hotel roles see nothing (fail closed) and the owner is unchanged |
| package-booking orders list | filtered in the query (`i.hotelId in :hotels`) |
| hotel arrivals | a `hotelId` outside the scope is 403 |
| special requests list / answer | list filtered in the query, answer of another hotel is 404 |
| voucher redeem (QR and short code) | a booking of another hotel is 403 `WRONG_HOTEL` with `hotelName` (the first part of the item description) so the reception sends the guest there; no guest data, nothing changed |
| invoice of an item, check-out | another hotel is 404 |
| crm support cases of a company | a case stores the hotel of its item (V17 `support_cases.hotel_id`, set at opening from the item, or from the only hotel of that company in the order). List filtered in the query, detail, reply, photos of another hotel 404. Cases opened before V17 have no hotel: only organization-wide roles see them |
| payment earnings, payouts, balance, bank account | escrow rows carry no hotel, so a hotel-scoped caller (HOTEL_MANAGER, HOTEL_OWNER of one hotel) gets 403 `HOTEL_SCOPED`; the owner reads as before. Commission rates stay readable (no money rows) |
| hotel-service | unchanged, HotelAccessGuard already checks the hotel |
| payment "Otel otel" (D150) | GET `/earnings/by-hotel(.csv)?month=`: the hotel of each escrow row comes from package-booking `/internal/orders/item-hotels`, so a HOTEL_MANAGER / HOTEL_OWNER reads the rows of his `hotelIds` only; Otel personeli 403 (no FINANCE_READ). Balance, payouts, bank account unchanged. HOTEL-EARNINGS-0150.md |

Live: `test-authz-0101.py` section "D148" (two hotels A and B of one company, Otel personeli and Otel müdürü of A against
B, owner against both). WRONG_HOTEL at the scan is a unit test (it needs a paid booking of B).

## Known by design, not changed

- The company sees the special request text of its own paid items, including health notes. That is the purpose of the
  request. It never appears in admin or other lists.
