# Partner onboarding contract: business application site, wizard, hotel documents

Status: written 2026-12-03 (D55, D56). Owner: architect. Workers implement; only the architect runs tests.

## 0. Why, and what the research says

Today a hotel organization uploads no document at all: it registers, an admin approves the organization, and its
hotels go public through the publication gates (room type, rate plan, prices, approved organization). Car rental and
bus partners already upload legal documents (CAR-RENTAL-CONTRACT 3, BUS-CONTRACT 3). The user asked (03.12) which
documents prove that a business is a hotel, the way Obilet or trivago do it. Findings (web, 03.12):

- Since 1 January 2024 every accommodation business in Türkiye needs at least a Basit Konaklama Turizm İşletmesi
  Belgesi; hotels hold a Turizm İşletmesi Belgesi from the Kültür ve Turizm Bakanlığı. Operating without one is illegal.
- The law fines unlicensed accommodation that advertises or sells online, requires the valid ministry certificate
  number in every listing, and forbids travel agencies from selling unlicensed accommodation (2634 m.5 as amended).
- The three layers of a lawful accommodation business: the municipality's İşyeri Açma ve Çalışma Ruhsatı, the ministry
  certificate (issued only after that licence exists), and the tax registration (vergi levhası).
- The ministry runs a public check ("Turizm İşletme Belgeli Tesis Sorgulama" on e-Devlet) that shows name, type,
  certificate number and status. There is no public API, so the check is manual.
- The bill for foreign platforms (Booking.com, Airbnb; in force 1 January 2027 if the General Assembly passes it)
  makes platforms verify the certificate numbers and show them in listings.
- trivago is a metasearch site (it sells no rooms): a hotelier claims the listing in Business Studio and proves
  ownership with a business e-mail or business documents. Obilet publishes nothing about how it onboards hotels; as a
  seller it falls under the same rule as any agency.

Decision (D55): a hotel organization proves it is a lawful accommodation business with two documents, both checked by
a Waylo admin: the **vergi levhası** (organization level) and the **ministry tourism certificate** of each hotel
(Turizm İşletmesi Belgesi; the Basit Konaklama Turizm İşletmesi Belgesi is accepted too). The municipal licence is
not asked for: the ministry certificate cannot exist without it. The certificate number is shown on the public hotel
page. Business applications move out of the customer app into a public business site with a guided wizard (D56).

Not in scope: the 7464 permit for daily-rented homes (Waylo lists no private homes), imza sirküleri and trade registry
gazette (no vertical asks for them today; follow-up), automatic e-Devlet checks (no API), payout IBAN (PAYOUT-CONTRACT 10
is an open user decision).

## 1. Hotel documents (hotel-service)

### 1.1 Data: Flyway `V16__hotel_documents.sql` (new file, never edit old ones)

Table `hotel_documents`, same shape as the car and bus `documents` tables:

| column | type | rule |
|---|---|---|
| id | UUID PK | |
| organization_id | UUID NOT NULL | |
| hotel_id | UUID NULL REFERENCES hotels(id) | NULL only for organization-level types |
| type | VARCHAR(40) NOT NULL | CHECK in (`TAX_CERTIFICATE`, `TOURISM_CERTIFICATE`) |
| document_number | VARCHAR(100) NOT NULL | trimmed, 1..100 chars |
| valid_until | DATE NULL | optional for both types (the tourism certificate has no end date) |
| status | VARCHAR(20) NOT NULL DEFAULT 'PENDING' | CHECK in (`PENDING`, `APPROVED`, `REJECTED`) |
| reject_reason | TEXT NULL | required when REJECTED |
| reviewed_by | UUID NULL, reviewed_at TIMESTAMPTZ NULL | |
| file_name VARCHAR(255), content_type VARCHAR(100), size_bytes BIGINT, storage_key VARCHAR(64) UNIQUE | NOT NULL | |
| uploaded_by | UUID NOT NULL | |
| created_at | TIMESTAMPTZ NOT NULL DEFAULT now() | |

Also `CHECK ((type = 'TAX_CERTIFICATE') = (hotel_id IS NULL))`, indexes on (organization_id), (hotel_id), (status,
created_at). RLS exactly like V9/V11 tables: ENABLE + FORCE, read/insert/update policies with `app_mode()` and
`app_org_ids()` on `organization_id`, GRANT to `waylo_app`. No ON DELETE CASCADE (documents are records); test cleanup
deletes them first (section 3).

### 1.2 Rules (package `com.waylo.hotelservice.documents`)

- `HotelDocumentType { TAX_CERTIFICATE(hotelLevel=false), TOURISM_CERTIFICATE(hotelLevel=true) }`. Both are required:
  `TAX_CERTIFICATE` once per organization, `TOURISM_CERTIFICATE` once per hotel.
- Upload: copy the car `DocumentService` behaviour: PDF, JPEG or PNG checked by magic bytes, max 10 MB, empty file 400
  `EMPTY_FILE`, too large 413 `FILE_TOO_LARGE`, other bytes the same code car uses for an unsupported file,
  `documentNumber` required 400 `INVALID_DOCUMENT`, `hotelId` required for TOURISM_CERTIFICATE and forbidden for
  TAX_CERTIFICATE (400 `INVALID_DOCUMENT`), the hotel must belong to the organization (404 otherwise). Files are stored
  under `waylo.hotel.documents-dir` (env `HOTEL_DOCUMENTS_DIR`, default `/data/hotel-documents`) with a random
  storage key and are never served without auth. Storage failure 503 `STORAGE_UNAVAILABLE`.
- Uploading again is allowed at any time (a rejected or expiring document is replaced by a new upload; old rows stay).
- Review: admin approves or rejects (reason required, 1..500 chars) a PENDING document; a reviewed one gives 409
  `DOCUMENT_ALREADY_REVIEWED`.
- Requirement state, per required (type, hotel): `APPROVED` if an APPROVED row exists whose `valid_until` is null or
  today or later (Europe/Istanbul); else `PENDING` if the newest row is PENDING; else `EXPIRED` if an approved row
  exists but all are expired; else `REJECTED` if the newest row is REJECTED (carry its reason); else `MISSING`.
- Access: the organization-level guard the partner hotel endpoints already use for creating hotels (`HOTEL_CREATE` via
  `HotelAccessGuard`); it works for a PENDING organization, which the wizard needs (applicants upload before approval).

### 1.3 Partner API (behind the gateway, `X-User-Id` from the token)

- `GET /api/partner/organizations/{orgId}/hotel-documents` -> list, newest first: `{id, type, hotelId, hotelName,
  documentNumber, validUntil, status, rejectReason, fileName, contentType, sizeBytes, createdAt, reviewedAt}`.
- `POST /api/partner/organizations/{orgId}/hotel-documents` multipart: `file`, `type`, `documentNumber`,
  `validUntil?` (yyyy-MM-dd), `hotelId?` -> 201 with the row.
- `GET /api/partner/organizations/{orgId}/hotel-documents/{id}/file` -> the bytes with the stored content type.
- `GET /api/partner/organizations/{orgId}/hotel-documents/status` ->
  `{complete, requirements: [{type, hotelId, hotelName, state, documentId, rejectReason}]}`; one TAX_CERTIFICATE
  entry plus one TOURISM_CERTIFICATE entry per hotel of the organization that is not ARCHIVED; `complete` is true when
  every entry is APPROVED. An organization without hotels gets only the TAX_CERTIFICATE entry.

### 1.4 Admin API (`X-User-Role: ADMIN`, same guard as the car and bus document endpoints)

- `GET /api/admin/hotel-documents?status=PENDING|APPROVED|REJECTED` (default PENDING, oldest first) -> rows of 1.3 plus
  `organizationId, organizationName, hotelCity` (organization name from auth; null when auth cannot answer, never fail
  the list for it).
- `GET /api/admin/hotel-documents/{id}/file`, `POST /api/admin/hotel-documents/{id}/approve`,
  `POST /api/admin/hotel-documents/{id}/reject {reason}`.

### 1.5 Publication gate (HOTEL-PUBLICATION-CONTRACT 1.3 gains a rule)

Where `HotelPublicationService` checks `ORGANIZATION_NOT_ACTIVE` today (partner submits a publication request, and the
admin decision that approves or publishes), it also checks the requirement state of the organization's
TAX_CERTIFICATE and the hotel's TOURISM_CERTIFICATE. Any state other than APPROVED gives 409 `DOCUMENTS_MISSING`
(message names the missing types). The organization check stays first. Hotels that are already PUBLISHED are not
touched (no query-time gate; demo and legacy hotels keep selling), and the admin's direct
`POST /api/admin/hotels/{hotelId}/publication-status` override stays as it is.

### 1.6 Public certificate number

`GET /api/hotels/{id}/tourism-certificate` (public, no login) -> `{"number": "..."}` with the number of the hotel's
newest APPROVED, unexpired TOURISM_CERTIFICATE, or `{"number": null}`. A hotel that is not public (the same rule as
`GET /api/hotels/{id}`) gives 404. The response carries no other document data.

### 1.7 Wiring

- api-gateway: route `/api/partner/organizations/*/hotel-documents` and `/api/partner/organizations/*/hotel-documents/**`
  and `/api/admin/hotel-documents/**` to hotel-service (extend the existing hotel route list; admin paths get the
  same admin protection as `/api/admin/car-documents/**`); the public GET follows the existing public `/api/hotels/**`
  rule (check it really is public, add it to the public matcher if not). `scripts/check-gateway-routes.py` must pass.
- docker-compose.yml (add lines only): volume `hotel_documents` mounted at `/data/hotel-documents` in hotel-service,
  env `HOTEL_DOCUMENTS_DIR`. The image must create the directory writable for the app user, as it does for
  `/data/hotel-media`.
- API-DOCS.md: the endpoints above.

### 1.8 Expired certificates delist the hotel (added 07.12)

The publication gate checks documents only when a hotel is published. A tourism certificate may carry an end date
(the basit konaklama certificate was issued for a limited time). From the day after the end date (Europe/Istanbul) a
hotel whose APPROVED tourism certificates are all expired is treated like a hotel of an inactive organization: it
disappears from the public list, search, discover, the typeahead counts, the detail endpoint and calendar (404 as for
any non-public hotel), and new quotes are refused the same way; existing holds, orders and vouchers are untouched.
Hotels without any approved certificate (legacy and demo hotels, see the admin list of 7) are not affected by this
rule; they are handled by the go-live clean-up. Implementation: a short-lived cache of the hotel ids with only expired
approved certificates (same pattern and TTL as the active-organization cache, computed in SQL on hotel_documents),
used wherever the active-organization filter is applied; it fails open only for this rule (a cache error never hides
the catalogue) and logs a warning. The admin list of 7 marks these hotels "Belgenin süresi doldu". A new upload and
approval makes the hotel public again without a new publication request. Tests: unit tests for the expiry set on the
Istanbul date, the public filter and quote refusal, and a Testcontainers test with a certificate that ended yesterday.

## 2. Business application (auth-service)

### 2.1 Data: Flyway `V10__organization_application.sql`

`organizations` gains `contact_name VARCHAR(120)`, `contact_title VARCHAR(80)`, `contact_phone VARCHAR(20)`,
`submitted_at TIMESTAMPTZ`, all NULL (old rows stay NULL).

### 2.2 API

- `POST /api/organizations` accepts optional `contactName` (1..120), `contactTitle` (1..80), `contactPhone`
  (`^\+?[0-9 ()-]{10,20}$`). Old callers that send none keep working.
- `PUT /api/organizations/{id}/application` `{name, legalType, contactName, contactTitle, contactPhone}` (all
  required): only the organization owner, only while status is PENDING and `submitted_at` is NULL, else 409
  `APPLICATION_LOCKED`; non-member 403; `businessType` never changes; the BUS rule of create (company only) applies.
- `POST /api/organizations/{id}/application/submit`: owner only; status must be PENDING (409
  `ORGANIZATION_NOT_PENDING`); contact name, title and phone must be present (400 `APPLICATION_INCOMPLETE`); sets
  `submitted_at` once (a second call returns the same timestamp). Documents are not checked here (they live in the
  vertical services); the wizard shows them and the admin approves both.
- `OrganizationResponse` and `MembershipResponse` gain `contactName, contactTitle, contactPhone, submittedAt`
  (null when unset). `GET /api/admin/organizations` returns them; admin approval does not require `submittedAt`
  (old scripts and organizations keep working).

## 3. Test fixtures that publish hotels

Every script and e2e fixture that submits a hotel publication request must first make the documents APPROVED, or it
now gets 409. One shared helper per language:

- Python: new `scripts/hotel_documents.py` (like `scripts/service_token.py`): `ensure_hotel_documents(base, owner_headers,
  admin_headers, org_id, hotel_id)` uploads a minimal valid PDF (bytes start with `%PDF-1.4`) as TAX_CERTIFICATE when
  the organization has no APPROVED one and as TOURISM_CERTIFICATE for the hotel, then approves them as admin.
  Document numbers are visibly test data: `TEST-VKN-<6 hex>`, `TEST-TB-<6 hex>`. Multipart with the standard library.
- Callers (grep `publication-requests` in scripts/ and frontend/e2e/): test-package-order, seed-data.sh (curl -F),
  test-cancellation, test-gateway-security, seed-demo, test-media-publication, test-quote-hold, test-rls,
  acceptance/full_hotel_flow, acceptance/tenant_matrix, test-payments, test-hotel-media, ui-fixture,
  test-public-projection, test-order, test-loyalty, e2e global-setup.ts, 04-admin.spec.ts, 11-media-request.spec.ts.
- Cleanup: every place that deletes test hotels (`DELETE FROM hotels` in scripts/*cleanup*, org_cleanup.py, e2e
  teardown, live scripts' own teardown) deletes `hotel_documents` of those organizations first.
- test-media-publication and test-public-projection gain checks: publication request without documents -> 409
  `DOCUMENTS_MISSING`; after approval -> request accepted; public `tourism-certificate` returns the number.

## 4. Web (frontend/, phase 2, follows WEB-THEME-CONTRACT and the mockups in ~/.jcode/scratch/day/design/)

New UI strings use the correct Turkish letters. Document labels: TAX_CERTIFICATE "Vergi levhası", TOURISM_CERTIFICATE
"Turizm işletmesi belgesi (Kültür ve Turizm Bakanlığı)" with the hint "Basit konaklama turizm işletmesi belgesi de
kabul edilir. Belge numarası tesis sayfanızda gösterilir; yasa bunu zorunlu tutar."

- `/isletme`: public business site with its own layout (no customer nav): headline, the three business types and what
  each lists, the real approval sequence (1 Başvuru, 2 Belgeler, 3 Waylo incelemesi, 4 Satışa açılış: hotel = oda
  tipi, fiyat planı, müsaitlik and yayın talebi; car = şube, araç, fiyat; bus = otobüs and sefer), the documents each
  type needs (from BUS_DOC_LABEL, the car document labels and the two hotel types), CTA "İşletme başvurusu yap". No
  invented numbers, logos or testimonials.
- `/isletme/basvuru`: login required (`/login?next=/isletme/basvuru`, register links keep `next`). Steps:
  1 İşletme türü (Otel / Araç kiralama / Otobüs firması); 2 Firma ve yetkili (unvan, şirket or şahıs (BUS: şirket
  only), yetkili ad soyad, görevi, telefon) -> creates the organization or updates it (2.2); 3 Tesis (hotel only: ad,
  il, adres, yıldız) -> creates the hotel with the existing hotel API (country Türkiye); 4 Belgeler: the type's list
  (hotel 1.2; car: COMPANY RENTAL_AUTHORIZATION + TAX_CERTIFICATE, INDIVIDUAL IDENTITY_DOCUMENT; bus:
  TRANSPORT_AUTHORIZATION + TAX_CERTIFICATE) with upload tiles, document number and the date where the type needs one,
  uploads go straight to the vertical's existing endpoint and show their state; 5 Özet ve gönder: everything entered,
  the state of each document from the status endpoint (hotel 1.3, car and bus `.../status`), "Başvuruyu gönder" ->
  submit (2.2), then a confirmation that says what happens next. Leaving and coming back resumes: an owned PENDING
  organization without `submittedAt` opens at its first incomplete step; a submitted one shows "Başvurun inceleniyor";
  an ACTIVE one links to /partner.
- Customer app: the "İşletmeni ekle" nav item goes; the footer gets "Waylo İşletme" -> /isletme. /partner without a
  membership shows a card linking to the wizard instead of the inline form; a PENDING organization shows "Başvurunu
  tamamla" (not submitted) or "Başvurun inceleniyor, gönderildi dd.MM.yyyy" (submitted).
- Partner, hotel organizations: "Belgeler" page (/partner/documents): the requirements of 1.3 with upload per entry,
  the rejection reason, the history with file links. A publication request that gets `DOCUMENTS_MISSING` shows
  "Yayın talebi için belgelerin onaylanması gerekiyor." with a link to that page.
- Admin: "Otel belgeleri" page (/admin/hotel-documents, same pattern as car-documents) with the hint "Belge numarasını
  e-Devlet'teki Turizm İşletme Belgeli Tesis Sorgulama hizmetinde kontrol edin; belge sahibi firma unvanıyla aynı
  olmalı." Admin organizations list shows business type, contact name, title, phone and "Başvuru gönderildi
  dd.MM.yyyy HH:mm" or "Taslak".
- Public hotel page: "Kültür ve Turizm Bakanlığı belge no: 12345" in the hotel facts when the number is not null.

## 5. Mobile (customer only)

Hotel detail shows the same line as the web hotel page from `GET /api/hotels/{id}/tourism-certificate`.

## 6. Tests and done

- hotel-service unit and Testcontainers tests: upload validation (magic bytes, size, hotelId rules, foreign hotel),
  requirement states (all five, expiry on the Istanbul date), status endpoint, admin approve/reject and double review,
  publication gate (409 then success), public number (null, number, 404 for a non-public hotel), RLS (another org
  cannot list or read). auth-service: create with and without contact fields, update lock after submit, submit rules
  and idempotence, responses carry the fields.
- Workers write the tests and never run them. Done means: static checks 0, all gradle modules green, web and mobile
  unit suites green, the live scripts of section 3 green, a live probe by the architect (wizard path for all three
  types, the publication gate, the public number) and Playwright web and mobile green.

## 7. Follow-ups (no user decision needed)

- Query-time delisting when a certificate with an end date expires: specified 07.12 in 1.8.
- Delivered 07.12: `GET /api/admin/hotels/without-certificate` and the list at the bottom of /admin/hotel-documents
  (PUBLISHED hotels without an approved, unexpired certificate: legacy and demo hotels) for the go-live clean-up.
- Imza sirküleri for companies across all three verticals, if the admin review shows it is needed.
