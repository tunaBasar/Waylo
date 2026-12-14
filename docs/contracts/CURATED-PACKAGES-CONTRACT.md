# CURATED-PACKAGES-CONTRACT (D118) - "Hazır paketler"

Status: binding for D118 (14.12.2026). Owner: architect. Product source: user 14.12 14:48, "işletmeler veya Waylo
paket tatil oluşturabilmeli ... tıpkı yayıncıların toplama bilgisayar oluşturabildiği gibi".

## 0. Idea
A business (any partner organization: HOTEL, CAR_RENTAL, BUS) or Waylo itself publishes a ready-made holiday, the
way a streamer publishes a PC build: a named set of concrete parts.

- a specific hotel (optionally a specific room type) for a fixed number of nights,
- the transport mode from an origin city (FLIGHT, BUS or NONE; trips depend on the date, so the mode and the
  origin are fixed, the trip is picked at the chosen date),
- optionally a rental car at a specific branch (optionally a category) for the whole stay.

The customer picks a start date and the number of adults. The existing trip planner then opens with every step
prefilled (hotel, room, transport origin and mode, car branch and category). Everything ends in the existing cart,
one payment, escrow and one QR per item. Nothing in payment, escrow, settlement or vouchers changes.

The package stores NO prices. Every price is live, from the existing hotel quote, flight, bus and car searches at the
chosen dates. No discount in v1. No fake data: every name, city and photo comes from the real catalogue.

Partner packages are moderated: a partner submits, a Waylo admin approves or rejects. Waylo packages are published
by the admin directly.

## 1. Data (package-booking-service, Flyway V28)
Table `curated_packages` (no RLS policy; authorization is in the service layer):

| column | type | rule |
|---|---|---|
| id | UUID PK | |
| owner_type | VARCHAR(10) NOT NULL | WAYLO or PARTNER |
| organization_id | UUID NULL | PARTNER only, NULL for WAYLO |
| creator_name | VARCHAR(120) NOT NULL | "Waylo" for WAYLO; for PARTNER the organization name from auth-service `GET /internal/organizations/{id}`, refreshed on every save |
| status | VARCHAR(20) NOT NULL | DRAFT, PENDING_REVIEW, PUBLISHED, REJECTED, ARCHIVED |
| rejection_reason | VARCHAR(500) NULL | set by reject, cleared by submit and publish |
| title | VARCHAR(80) NOT NULL | 5..80 chars, trimmed |
| summary | VARCHAR(200) NOT NULL | 10..200 chars, one sentence for cards |
| description | VARCHAR(2000) NULL | |
| city | VARCHAR(80) NOT NULL | copied from the hotel, client value ignored |
| nights | SMALLINT NOT NULL | 1..21 |
| start_from, start_to | DATE NULL | check-in window; both optional; start_to >= start_from |
| hotel_id | UUID NOT NULL | |
| hotel_name | VARCHAR(200) NOT NULL | snapshot from hotel-service |
| hotel_stars | SMALLINT NULL | snapshot |
| cover_media_id | UUID NULL | snapshot of the hotel's `coverMediaId` |
| cover_credit | VARCHAR(300) NULL | snapshot of the hotel's `coverCredit` |
| room_type_id | UUID NULL | NULL = the customer chooses the room |
| room_type_name | VARCHAR(200) NULL | snapshot |
| transport_mode | VARCHAR(10) NOT NULL | FLIGHT, BUS or NONE |
| origin_city | VARCHAR(80) NULL | required for FLIGHT and BUS, NULL for NONE |
| car_branch_id | UUID NULL | NULL = no car in the package |
| car_branch_name | VARCHAR(200) NULL | snapshot, required when car_branch_id is set |
| car_category | VARCHAR(20) NULL | ECONOMY, COMPACT, MIDSIZE, FULLSIZE, SUV, MINIVAN, VAN, LUXURY or NULL (any) |
| created_by | UUID NOT NULL | X-User-Id |
| created_at, updated_at | TIMESTAMPTZ NOT NULL | |
| submitted_at, published_at | TIMESTAMPTZ NULL | |
| version | BIGINT NOT NULL DEFAULT 0 | optimistic lock |

Indexes: (status, published_at DESC), (organization_id), (city).

Table `orders`: new column `curated_package_id UUID NULL` plus an index.

## 2. Validation on create and update
Errors are 422 `PACKAGE_INVALID` with `field` (same ErrorResponse shape as other 422s in the service).

- hotelId: hotel-service `GET /api/hotels/{id}` (existing HotelServiceClient; extend `HotelDto` with
  `UUID coverMediaId, String coverCredit`). Must exist and be active. The server copies name, city, starRating,
  coverMediaId and coverCredit.
- roomTypeId: if set it must belong to the hotel. Use the existing hotel-service room type read if package-booking
  can reach one cheaply; otherwise accept `roomTypeName` from the request (2..200 chars). The admin review covers it.
- transportMode FLIGHT or BUS: originCity 2..80 chars and not the package city (compare case- and
  Turkish-diacritics-insensitively). NONE: originCity is stored as NULL.
- carBranchId: when set, `carBranchName` 2..200 chars is required (sent by the panel from `/api/car-branches`).
  carCategory must be one of the listed values or null.
- nights 1..21, title, summary, description lengths as in section 1, start window order.
- submit, publish and approve additionally require `start_to` to be NULL or not before today (Europe/Istanbul),
  else 422 PACKAGE_INVALID field=startTo.
- A partner may have at most 50 packages that are not ARCHIVED: 409 PACKAGE_LIMIT.

v1 has no server-side ownership rule (a car rental company may build around any hotel). The admin review is the
guard.

## 3. States
PARTNER packages:

- DRAFT -> PENDING_REVIEW (partner `submit`)
- REJECTED -> PENDING_REVIEW (partner `submit`)
- PENDING_REVIEW -> PUBLISHED (admin `publish` = approve)
- PENDING_REVIEW -> REJECTED (admin `reject` with reason)
- PUBLISHED -> REJECTED (admin `reject` = take down, with reason)
- PENDING_REVIEW or PUBLISHED -> DRAFT (partner `withdraw`)
- any state except ARCHIVED -> ARCHIVED (partner or admin `archive`, terminal)
- PUT is allowed only in DRAFT and REJECTED, else 409 PACKAGE_NOT_EDITABLE.

WAYLO packages:

- DRAFT -> PUBLISHED (admin `publish`)
- PUBLISHED -> DRAFT (admin `unpublish`)
- any state except ARCHIVED -> ARCHIVED (admin `archive`)
- PUT only in DRAFT, else 409 PACKAGE_NOT_EDITABLE.

Any other transition: 409 PACKAGE_STATE.

## 4. Endpoints
All responses use the service's `ApiResponse` envelope (`{ "data": ..., "message": ... }`).
Gateway: add `/api/curated-packages`, `/api/curated-packages/**`, `/api/admin/curated-packages`,
`/api/admin/curated-packages/**` and `/api/partner/organizations/*/curated-packages/**` (plus the bare collection
path) to the package-booking route. The two public GETs must work without a token, like the public hotel reads.

### 4.1 Public
- `GET /api/curated-packages?city=&page=0&size=12` (size 1..50): PUBLISHED packages whose window has not ended
  (start_to NULL or >= today), newest `publishedAt` first. `city` filters case- and diacritics-insensitively.
  Returns `CuratedPackagePage`.
- `GET /api/curated-packages/{id}`: PUBLISHED only, else 404 PACKAGE_NOT_FOUND.

### 4.2 Partner (header X-User-Id, organization path variable)
Permission `PACKAGE_MANAGE` through the existing auth-service access check (403 otherwise). A package of another
organization is 404 PACKAGE_NOT_FOUND.

- `GET /api/partner/organizations/{orgId}/curated-packages`: list of `ManagedCuratedPackage` (not ARCHIVED),
  `updatedAt` desc, no paging.
- `POST` (same path): body `CuratedPackageRequest`, 201, status DRAFT.
- `GET /{id}`, `PUT /{id}`: `PUT` takes the same body as `POST`.
- `POST /{id}/submit`, `POST /{id}/withdraw`: return the package.
- `DELETE /{id}`: archive, 204.

### 4.3 Admin (X-User-Role ADMIN, the same check AdminOrderController uses)
- `GET /api/admin/curated-packages?status=&ownerType=&page=0&size=20`: returns a `ManagedCuratedPackagePage`.
- `POST`: creates a WAYLO DRAFT (organization_id NULL, creator_name "Waylo").
- `PUT /{id}`: WAYLO DRAFT only.
- `POST /{id}/publish`: publishes a WAYLO DRAFT or approves a PARTNER PENDING_REVIEW package.
- `POST /{id}/reject` with body `{ "reason": "5..500 chars" }`.
- `POST /{id}/unpublish`: WAYLO only.
- `DELETE /{id}`: archive, 204.

### 4.4 Order link
`PackageOrderCreateRequest` gets an optional top-level `UUID curatedPackageId`.

- When it is present the package must be PUBLISHED, else 422 PACKAGE_UNAVAILABLE.
- The value is stored in `orders.curated_package_id` and returned as `curatedPackageId` in `OrderResponse`
  (null when absent).
- Items and prices are not compared with the package in v1.
- `orderCount` in managed responses = number of orders with that package id that reached payment (use the
  paid-or-later statuses of `OrderStatus`). Count it without partner RLS (only the number is exposed).

### 4.5 JSON
```ts
type PackageOwnerType = 'WAYLO' | 'PARTNER';
type PackageStatus = 'DRAFT' | 'PENDING_REVIEW' | 'PUBLISHED' | 'REJECTED' | 'ARCHIVED';
type PackageTransportMode = 'FLIGHT' | 'BUS' | 'NONE';

interface CuratedPackage {               // public
  id: string; ownerType: PackageOwnerType; creatorName: string;
  title: string; summary: string; description: string | null;
  city: string; nights: number; startFrom: string | null; startTo: string | null;   // ISO dates
  hotel: { id: string; name: string; stars: number | null; coverMediaId: string | null; coverCredit: string | null;
           roomTypeId: string | null; roomTypeName: string | null };
  transport: { mode: PackageTransportMode; originCity: string | null };
  car: { branchId: string; branchName: string; category: string | null } | null;
  publishedAt: string | null;
}
interface ManagedCuratedPackage extends CuratedPackage {   // partner and admin
  status: PackageStatus; rejectionReason: string | null; organizationId: string | null;
  createdAt: string; updatedAt: string; submittedAt: string | null; orderCount: number;
}
interface CuratedPackagePage { items: CuratedPackage[]; page: number; size: number; total: number }
interface ManagedCuratedPackagePage { items: ManagedCuratedPackage[]; page: number; size: number; total: number }
interface CuratedPackageRequest {
  title: string; summary: string; description?: string | null; nights: number;
  startFrom?: string | null; startTo?: string | null;
  hotelId: string; roomTypeId?: string | null; roomTypeName?: string | null;
  transportMode: PackageTransportMode; originCity?: string | null;
  carBranchId?: string | null; carBranchName?: string | null; carCategory?: string | null;
}
```

### 4.6 Error codes
PACKAGE_NOT_FOUND 404, PACKAGE_INVALID 422 (+field, sent as `details.field` in the existing ErrorResponse shape), PACKAGE_NOT_EDITABLE 409, PACKAGE_STATE 409,
PACKAGE_LIMIT 409, PACKAGE_UNAVAILABLE 422, 403 without PACKAGE_MANAGE. Turkish texts live in the clients
(`frontend/src/lib/curated-packages.ts`, `mobile/src/features/packages/curatedPackages.ts`).

## 5. auth-service
New `Permission.PACKAGE_MANAGE`: allowed for ORGANIZATION_OWNER (any business type), HOTEL_OWNER and
HOTEL_MANAGER. HOTEL_STAFF is not allowed (the same roles as FINANCE_READ).

## 6. Panels (web)
Partner, `/partner/packages`:

- Nav item "Paketlerim" for owner and manager roles, for every business type.
- The list shows: title, city, "3 gece", status chip (Taslak / İncelemede / Yayında / Reddedildi), the rejection
  reason, "N satış" and actions by state (Düzenle, İncelemeye gönder, Yayından kaldır, Arşivle with a confirm).
- Empty state: "Henüz paketiniz yok. Otelinizi ulaşım ve araçla birlikte hazır paket olarak sunun." with the
  button "Yeni paket".

Editor, `/partner/packages/new` and `/partner/packages/[id]`. Sections:

1. Paket bilgileri: Başlık, Kısa açıklama, Açıklama.
2. Otel: pick the city, then the hotel from public search; for HOTEL organizations their own hotels are offered
   first. Then the room type, or "Oda seçimini müşteri yapsın". Then "Gece sayısı" (1..21).
3. Ulaşım: Uçak / Otobüs / Ulaşım yok, plus "Kalkış şehri".
4. Araç: optional. A branch in the hotel's city from `/api/car-branches?q=<city>`, and a category or "Fark etmez".
5. Satış dönemi: optional "İlk giriş tarihi" and "Son giriş tarihi".

The editor has a text preview of what the customer will see (the section 7 lines). Buttons: "Taslağı kaydet" and
"İncelemeye gönder".

Admin, `/admin/packages`:

- Nav item "Hazır paketler".
- Status tabs, with İncelemede first. Approve ("Yayınla"), reject with a reason dialog ("Reddet"), take down,
  archive.
- "Yeni Waylo paketi" uses the same editor. Publish and unpublish for WAYLO packages.

## 7. Customer (web and app)
Texts shared by both clients, in the shared libs:

- creator line: "Hazırlayan: Waylo" or "Hazırlayan: {creatorName}"
- nights: "{n} gece"
- included lines:
  - `Otel: {hotel} · {roomTypeName | "Oda seçimi sizde"} · {n} gece`
  - `Ulaşım: {originCity} çıkışlı uçak, gidiş-dönüş`, or `... otobüs ...`, or no line for NONE
  - `Araç: {branchName} · {category text, if any} · konaklama boyunca`

The shared libs (`frontend/src/lib/curated-packages.ts` = `mobile/src/features/packages/curatedPackages.ts`,
identical, import-free) hold the types, paths, texts, form checks and panel action rules. Use them, do not fork them.

Discovery:

- Web: a "Hazır paketler" section on the home page (max 6, `GET /api/curated-packages?size=6`) and a list page
  `/paketler`.
- App: a "Hazır paketler" shelf on Keşfet below the next-trip card, and a list screen.
- The section is hidden when the list is empty. No placeholder packages, ever.

Card: the hotel cover photo with its credit (the existing hotel cover helpers), title, city · nights, creator line,
mode icons (hotel, flight or bus, car). Price line (added 14.12 15:25): one hotel calendar call per card
(`/api/hotels/{id}/calendar`, from today, 60 days, 2 adults) and the cheapest run of `nights` consecutive available
nights inside the package window gives "2 yetişkin · {n} gece konaklama {total} TL'den". No line when the calendar
has no complete run or fails. Transport and car prices are never on the card (they depend on the date).

Detail (web `/paketler/[id]`, app `package/[id]`):

- Photo with credit, title, creator line, summary, description and the included lines.
- Start date picker inside the window and not in the past. The check-out date is start + nights.
- Adults: 1..9 for FLIGHT, 1..5 for BUS, 1..10 for NONE.
- The hotel calendar API marks unavailable start dates. When it returns prices, show "Konaklama {total} TL'den
  başlıyor" for the chosen stay.
- The button "Paketi planla" starts the existing planner with the city, adults, the hotel, check-in/check-out, the
  transport mode and origin, the car branch and category, and `curatedPackage { id, title, roomTypeId,
  carBranchId, carCategory }`.
- On every planner step the package choice is preselected or highlighted with a "Pakette" badge: the room type
  first, the origin city filled in, the branch and the category filled in. A NONE transport skips the transport
  step; no car skips the car step.

Cart:

- The cart keeps a cart-level tag `{ id, title }` and shows "Hazır paket: {title}" with "Paketten ayır" (removes
  only the tag).
- Checkout sends `curatedPackageId`.
- On 422 PACKAGE_UNAVAILABLE the client drops the tag, shows "Bu hazır paket artık satışta değil. Ürünleri tek tek
  satın alabilirsiniz." and the next try goes through without the tag.

## 8. Not in v1
Prices or discounts on packages, packages with activities, server-side checks of the cart against the package,
children in the package party, the creator's commission share.

## 9. Review mails (D118 part 2, 14.12 15:20)
package-booking-service publishes, through its existing outbox, one event per admin decision on a PARTNER package
(never for WAYLO packages): topic `curated-package-events`, type `CURATED_PACKAGE_REVIEWED`.

```json
{ "eventId": "uuid", "occurredAt": "2026-12-14T12:00:00Z", "packageId": "uuid", "organizationId": "uuid",
  "title": "...", "decision": "PUBLISHED | REJECTED | TAKEN_DOWN", "reason": "... or null" }
```

- `publish` of a PENDING_REVIEW package: PUBLISHED (reason null).
- `reject` of a PENDING_REVIEW package: REJECTED; `reject` of a PUBLISHED package: TAKEN_DOWN.

notification-service consumes it (idempotent on eventId like the other consumers) and mails the organization's
contacts (the same auth-service contacts lookup the partner support mails use). Texts:

| decision | subject | body |
|---|---|---|
| PUBLISHED | Paketiniz yayında: {title} | “{title}” paketiniz Waylo ekibi tarafından onaylandı ve müşterilere açıldı. Paketlerinizi işletme panelindeki Paketlerim sayfasından yönetebilirsiniz. |
| REJECTED | Paketiniz onaylanmadı: {title} | “{title}” paketiniz yayına alınmadı. Gerekçe: {reason} Paketi düzenleyip yeniden incelemeye gönderebilirsiniz. |
| TAKEN_DOWN | Paketiniz yayından kaldırıldı: {title} | “{title}” paketiniz Waylo ekibi tarafından yayından kaldırıldı. Gerekçe: {reason} Paketi düzenleyip yeniden incelemeye gönderebilirsiniz. |

Every mail links to `{frontend base URL}/partner/packages/{packageId}` with the button text "Paketi görüntüle".
The reason is the admin's own text, HTML-escaped; add a final period only when it does not end with . ! or ?.
