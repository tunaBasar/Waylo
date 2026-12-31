# Driving licence contract (night shift 2026-11-29, user direction A.3)

User (27.11): a car can only be rented by a customer who has uploaded a driving licence that an admin approved;
without approval the rental cannot be completed (upload + approval flow, licence class, validity date, licence-age
rules). Competitors: Turo, Getaround, FreeNow car sharing all require a verified licence before the first booking.

## 1. Backend (car-rental-service, owner of rentals and car documents)
Flyway (next free version): table `driver_licences`
`id UUID PK, user_id UUID NOT NULL UNIQUE, full_name VARCHAR(200) NOT NULL, licence_class VARCHAR(8) NOT NULL,
birth_date DATE NOT NULL, issue_date DATE NOT NULL, expiry_date DATE NOT NULL, front_storage_key, front_content_type,
back_storage_key, back_content_type, status VARCHAR(16) NOT NULL (PENDING|APPROVED|REJECTED), reject_reason
VARCHAR(500), reviewed_by UUID, reviewed_at TIMESTAMP, created_at, updated_at`. One record per user; a new upload
replaces the record and its files (old files deleted) and sets PENDING. Files are stored like car documents
(`DocumentFiles`: magic-byte content type, JPEG/PNG only for licences, max size as documents), never in logs.
No licence number is stored (data minimisation: the photo shows it; the supplier checks the card at pickup).

Customer endpoints (authenticated customer, own record only):
- `GET /api/driver-licence` -> `{ status, fullName, licenceClass, birthDate, issueDate, expiryDate, rejectReason,
  reviewedAt, createdAt }` or 404 `DRIVER_LICENCE_NOT_FOUND`.
- `POST /api/driver-licence` multipart `front`, `back` (files) + `fullName`, `licenceClass` (B|BE), `birthDate`,
  `issueDate`, `expiryDate`. Validation 400 `INVALID_LICENCE` with a field message: age >= 18 at upload, issue date
  after the 18th birthday and not in the future, expiry after today and after issue date.
- `GET /api/driver-licence/files/{front|back}` (own images), `DELETE /api/driver-licence` (KVKK: removes the record and
  files; future rentals need a new upload).
Admin endpoints: `GET /api/admin/driver-licences?status=PENDING` (list incl. user id, name, dates, status, createdAt),
`GET /api/admin/driver-licences/{id}/files/{side}`, `POST /api/admin/driver-licences/{id}/approve`,
`POST /api/admin/driver-licences/{id}/reject` `{ reason }` (reason required, 3..500 chars). Every decision is audited
like car documents (reviewed_by, reviewed_at).

Gate: the car hold (`HoldService.hold`, called by package-booking when an order is created) checks the licence of
`principalUserId` against the rate of the category and the rental dates, in this order, with these codes
(`BusinessRuleException`, HTTP 422, same as `DRIVER_TOO_YOUNG`; corrected 04:44, the first draft said 409):
`DRIVER_LICENCE_REQUIRED` (no record), `DRIVER_LICENCE_PENDING`, `DRIVER_LICENCE_REJECTED`,
`DRIVER_LICENCE_EXPIRED` (expiry before the return date), `DRIVER_LICENCE_CLASS` (class not B/BE),
`DRIVER_LICENCE_TOO_NEW` (full years between issue date and pickup date < `minLicenseYears`), `DRIVER_TOO_YOUNG`
(age at pickup from the licence birth date < `minDriverAge`; the self-declared search age is no longer trusted at hold
time). package-booking passes these codes and messages through unchanged to the client (check how it maps car hold
errors today; keep its envelope).
Gateway: routes for `/api/driver-licence/**` and `/api/admin/driver-licences/**` to car-rental-service (customer path
authenticated, admin path ADMIN only, same filters as the other car routes); `scripts/check-gateway-routes.py` passes.

## 2. Clients
Texts (both clients; web in the ASCII style of the file it edits):
REQUIRED "Araç kiralamak için onaylı ehliyet gerekir. Ehliyetinizi yükleyin.", PENDING "Ehliyetiniz inceleniyor. Onaydan
sonra araç kiralayabilirsiniz.", REJECTED "Ehliyetiniz onaylanmadı: {reason}. Yeniden yükleyin.", EXPIRED "Ehliyetinizin
geçerlilik tarihi dönüş tarihinden önce bitiyor.", CLASS "Bu araç için B sınıfı ehliyet gerekir.", TOO_NEW "Bu araç
sınıfı için ehliyetiniz en az {n} yıllık olmalı.", TOO_YOUNG (existing text). Every one of these errors links to the
licence screen.
- Mobile: `src/app/licence.tsx` "Ehliyetim": status card (StatusPill Onay bekliyor / Onaylandı / Reddedildi + reason),
  form (Ad soyad (ehliyetteki gibi), sınıf chips B / BE, Doğum tarihi, Veriliş tarihi, Geçerlilik tarihi, Ön yüz and
  Arka yüz photo with camera or library via `expo-image-picker` installed with `npx expo install`), KVKK note "Ehliyet
  fotoğraflarınız yalnızca araç kiralama doğrulaması için kullanılır.", "Ehliyet bilgilerimi sil". Profile row
  "Ehliyetim" with the status. Cars tab: before "Sepete ekle" a signed-in user without APPROVED licence sees the
  REQUIRED/PENDING/REJECTED text and a button "Ehliyetimi yükle" (adding to the cart is still allowed; the order is
  blocked server-side); order creation errors with the codes above show the mapped text.
- Web: customer profile section "Ehliyet" (same form with file inputs), admin page `/admin/driver-licences`
  (pending list first, images, approve, reject with reason) linked from the admin nav; car checkout errors mapped.

## 3. Order while the licence is under review, foreign licences (DECISIONS-3112 section 2, 31.12.2026)
This section changes section 1 where they differ.
- Hold gate: PENDING passes when the pickup is more than 24 h away (`LicenceRules.checkForHold`); expiry, class, licence
  years and age run on the uploaded data. Within 24 h: 422 `DRIVER_LICENCE_PENDING` ("Araç alışına 24 saatten az kaldı.
  Ehliyetiniz onaylanmadan bu araç ayrılamaz."). The rental (V14) stores `licence_pending`, `licence_deadline_at` (pickup
  minus 24 h), the rate's `min_license_years` / `min_driver_age`, and no licence snapshot.
- Approval re-checks every waiting rental with the approved data and writes the snapshot; a paid rental that fails is
  cancelled at once (`LICENCE_CHECK_FAILED`). Rejection mails the nearest deadline. A new upload sets PENDING again; a
  rental with an approved snapshot is untouched. Deleting the licence warns first when a rental waits.
- `LicenceDeadlineScheduler` cancels a CONFIRMED waiting rental at its deadline (`LICENCE_DEADLINE`). Approval and job
  are single conditional UPDATEs on the row (`PendingLicenceRentals`): exactly one wins (real PostgreSQL test). A HELD
  rental is not cancelled while its payment may run; it is cancelled on the first run after its confirm, so the money
  always takes the paid path. The cancel writes `carLicenceDeadline` on topic `car-rental-events` and the company mail;
  package-booking queues it (`car_licence_refunds`, V33) and refunds that car item through the Waylo/seller cancel path
  (`carrierCancelBus` covers CAR: FREE_CANCELLATION, every payer his share, points back, voucher void), retrying outages
  until they pass, ending on a business answer, under the voucher then item locks the customer's item cancel takes too.
- `LicenceRules.checkForPickup(Rental)`: 422 `DRIVER_LICENCE_NOT_APPROVED` for a waiting or licence-cancelled rental
  (lane arac-iade calls it at the pickup scan).
- Foreign licences: `country` (ISO alpha-2, old rows TR), class B, BE or OTHER ("Diğer"; the reviewer approves it as B
  or BE), no "issued after the 18th birthday" rule, still 18 at upload, optional third image (translation or
  international driving permit), approval by hand; admin list shows and filters the country, pending sorted by deadline.
- Official source (Nüfus ve Vatandaşlık İşleri Genel Müdürlüğü, Sürücü Belgeleri Hizmetleri SSS,
  https://www.nvi.gov.tr/sss-surucu-belgeleri-hizmetleri): since 01.01.2016 foreigners may drive in Türkiye with a
  licence obtained abroad for 6 months; after that they need a licence from Türkiye. The form says only this, with the
  link. Waylo does not know the entry date and does not check the 6 months.
