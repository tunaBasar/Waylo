# IYZICO contract (D95, D96, D97)

User 08.12 17:11 and 17:43: the iyzico sandbox account is open and its keys are in `.env` (`IYZICO_API_KEY`,
`IYZICO_SECRET_KEY`, both `sandbox-`; checked 17:44 with a read-only BIN query). Connect iyzico as the real payment
provider behind configuration; the TEST provider stays the default. The sandbox account is not a marketplace yet
(`POST /onboarding/submerchant` answers 2000 "Bu servis sadece pazaryeri müşterilerine açıktır", BLOCKERS B9): build
everything now, unit-test against recorded JSON, and test the new checkout flow live with the TEST hosted mode (3.7).
Only the live iyzico marketplace run waits for iyzico.

Rules for workers: CLAUDE.md Agent working rules; tests written, never run (compile, tsc and eslint only, through
heavy.sh, one command at a time); edit files only with the edit/write tools; no commit; new Flyway migrations only; one
constructor per bean; compose files only get added lines; correct Turkish letters, the app speaks in the "siz" form;
never print or log a key, a full IBAN, a TCKN/VKN or card data.

## 0. iyzico facts this contract relies on (docs read 08.12, `~/.jcode/scratch/d08/psp/`)

- Base URLs: sandbox `https://sandbox-api.iyzipay.com`, live `https://api.iyzipay.com`. JSON in, JSON out; HTTP 200
  also for failures: `status` `success|failure`, `errorCode`, `errorMessage`, `conversationId` echoed.
- Auth (IYZWSv2, checked live 08.12): `rnd` = random string; `signature` = hex(HMAC-SHA256(secretKey, rnd + uriPath +
  body)) where uriPath is the path without host and query and body the exact bytes sent; header
  `Authorization: IYZWSv2 ` + base64("apiKey:" + apiKey + "&randomKey:" + rnd + "&signature:" + signature) and header
  `x-iyzi-rnd: rnd`.
- Response signatures: hex(HMAC-SHA256(secretKey, values joined with ":")), prices with trailing zeros removed
  (`50.00` -> `50`, `10.50` -> `10.5`). CF initialize: conversationId, token. CF retrieve: paymentStatus, paymentId,
  currency, basketId, conversationId, paidPrice, price, token.
- Marketplace (Pazaryeri): every basket item carries `subMerchantKey` and `subMerchantPrice` (the amount sent to the
  sub-merchant's IBAN once the item is approved); the marketplace keeps price - subMerchantPrice - iyzico fee (FAQ:
  100 TL item, 4 TL iyzico fee, subMerchantPrice 80 -> sub-merchant 80, marketplace 16). Every basket item needs a
  subMerchantKey (5077); the marketplace sells its own products through its own sub-merchant. Prices must be > 0
  (5050), basket items must add up to `price` (5062), one payment is below 100.000 TL unless iyzico raises the limit
  (5008). `withholdingTax` per item is reporting only, the net goes in `subMerchantPrice` (FAQ "Stopaj").
- Sub-merchant: `POST /onboarding/submerchant` (update `PUT`, read `POST /onboarding/submerchant/detail
  {subMerchantExternalId}`), `subMerchantType` PERSONAL (email, gsmNumber, address, contactName, contactSurname,
  identityNumber, subMerchantExternalId), PRIVATE_COMPANY (email, gsmNumber, address, taxOffice, legalCompanyTitle,
  subMerchantExternalId; identityNumber, taxNumber optional), LIMITED_OR_JOINT_STOCK_COMPANY (email, gsmNumber,
  address, taxOffice, taxNumber, legalCompanyTitle, subMerchantExternalId). The IBAN may come later but must exist
  before the first approval and match the name; an approval fails without the sub-merchant's identityNumber (5024),
  so every type sends the TCKN of its owner or authorised person. Returns `subMerchantKey`. Sub-merchants cannot be
  deleted. Errors 2001 not found, 2002 external id exists, 2005 IBAN missing, 2009-2015 field rules.
- Checkout Form (CF): `POST /payment/iyzipos/checkoutform/initialize/auth/ecom` {locale tr, conversationId, price,
  paidPrice, currency TRY, basketId, paymentGroup PRODUCT, callbackUrl, enabledInstallments, buyer {id, name, surname,
  identityNumber, email, gsmNumber, registrationAddress, city, country, ip}, billingAddress {contactName, city,
  country, address}, basketItems [{id, name, category1, itemType VIRTUAL, price, subMerchantKey, subMerchantPrice}]};
  no shippingAddress when every item is VIRTUAL. Returns `token`, `paymentPageUrl`, `checkoutFormContent`. The card
  form and 3DS run on iyzico's page; card data never reaches Waylo. Afterwards the customer's browser is sent to
  `callbackUrl` with a form POST carrying `token`. The result comes only from `POST
  /payment/iyzipos/checkoutform/auth/ecom/detail {token}`: paymentStatus (SUCCESS, FAILURE, others = not finished),
  paymentId, price, paidPrice, currency, basketId, fraudStatus (1 approved, 0 in review, -1 rejected),
  iyziCommissionRateAmount, iyziCommissionFee, itemTransactions[] {itemId, paymentTransactionId, price, paidPrice,
  subMerchantKey, subMerchantPrice, transactionStatus}, signature.
- After payment: approve `POST /payment/iyzipos/item/approve {paymentTransactionId}` (5064 = already approved, treat
  as success), disapprove `POST /payment/iyzipos/item/disapprove`; only by code. Refund `POST /payment/refund
  {paymentTransactionId, price, currency, ip}` (partial and repeated while within the item's paid price, up to 365
  days). Cancel `POST /payment/cancel {paymentId}`: same day only, whole payment, leaves no statement entry.
- Webhooks need an HTTPS URL set in the merchant panel (D88: no domain), so this contract does not use them (11).
- Sandbox: test cards 5890040000000016 (Akbank Mastercard debit), 5526080000000006 (Akbank Mastercard credit),
  4766620000000001 (Denizbank Visa debit); any future expiry and any CVC; real cards are refused.

## 1. Switch and configuration (payment-service)

- `waylo.payments.provider`: `TEST` (default) or `IYZICO`. IYZICO needs `IYZICO_API_KEY` and `IYZICO_SECRET_KEY`;
  missing -> the service refuses to start and names the missing variable (never a value). `waylo.payments.iyzico.
  base-url` defaults to the sandbox URL; a key without the `sandbox-` prefix or the live URL refuses to start unless
  `waylo.payments.iyzico.allow-live=true` (default false).
- docker-compose.yml payment-service gets two added lines: `IYZICO_API_KEY: "${IYZICO_API_KEY:-}"` and
  `IYZICO_SECRET_KEY: "${IYZICO_SECRET_KEY:-}"`. New override `scripts/docker-compose.iyzico.yml` sets
  `WAYLO_PAYMENTS_PROVIDER: IYZICO` for the live iyzico run (same pattern as `scripts/docker-compose.bus-test.yml`).
- `waylo.payments.iyzico.callback-base-url`: empty in dev, then the callback URL is built from the checkout request's
  `X-Forwarded-Proto`/`X-Forwarded-Host` (the host the client reached the API on is reachable from the same device's
  browser: `localhost:8080` on web, `10.0.2.2:8080` in the Android emulator). Production sets the public URL.
- `waylo.payments.iyzico.web-return-url` (default `http://localhost:3000/odeme/sonuc`); mobile sends its own return URL
  (3.1), accepted only with the prefix `waylo://` or, when `waylo.payments.iyzico.allow-expo-return=true` (dev
  default true, false under the prod profile), `exp://` or `exps://`. Anything else -> 400 RETURN_URL_NOT_ALLOWED.
- `IyzicoClient` (RestClient): connect 5 s, read 30 s; logs only path, status, errorCode, conversationId and duration.
  Errors become `ProviderException(code, message)` with iyzico's errorCode.

## 2. Sub-merchants ("Ödeme alma bilgileri")

2.1 Table `payout_profiles` (payment-service, new migration): organization_id unique, legal_form `PERSONAL |
PRIVATE_COMPANY | LIMITED_OR_JOINT_STOCK_COMPANY`, legal_title (unvan; PERSONAL: full name), contact_first_name,
contact_last_name, identity_number (TCKN of the owner or authorised person, encrypted with the IBAN key, `last4`
shown), tax_office, tax_number (VKN, 10 digits; required for LIMITED_OR_JOINT_STOCK_COMPANY, optional for
PRIVATE_COMPANY), address (5-255 chars), city, email, gsm_number (E.164, +90 default), withholding_status
`WITHHOLD | EXEMPT` (default WITHHOLD, 9), exemption_reason, exemption_document_id, status `DRAFT | SUBMITTED |
ACTIVE | REJECTED | SYNC_FAILED`, reject_reason, last_sync_error, version, audit columns. The provider key stays in
`supplier_payout_accounts` (provider, sub_merchant_key, status) as today.

2.2 Validation: TCKN checksum (the BUS passenger rule), VKN checksum, E.164, address length; the organisation's bank
account must be VERIFIED and its holder name must equal the legal title (companies) or the contact name (PERSONAL),
compared Turkish-case-insensitively -> otherwise 422 `PAYOUT_NAME_MISMATCH` "IBAN sahibi ile yasal unvan aynı olmalı.".

2.3 Partner API and screen (owner writes, owner and manager read, FINANCE_READ rule of D75):
`GET|PUT /api/partner/organizations/{id}/payout-profile`, `POST .../payout-profile/submit`. Web partner "Kazançlar"
area gets "Ödeme alma bilgileri": form prefilled from the organisation (name, legalType, contact), status badge
("Taslak", "İncelemede", "Etkin", "Reddedildi: {sebep}", "iyzico kaydı başarısız"), note "Bilgiler vergi levhanızla
aynı olmalıdır." (`PERSONAL`: "Bilgiler kimliğinizle aynı olmalıdır."). How the money arrives is one page text (PERSONA-FIXES-CONTRACT 1.4).
PUT 400 `PAYOUT_EMAIL_REJECTED` (D104): e-mail whose last domain label is test, example, invalid, localhost or local, or
whose local part contains "+" (iyzico error 5); example.com stays valid.

2.4 Admin: the existing bank-account review becomes "Ödeme alma bilgileri" review (profile, masked IBAN, documents
link). "Onayla" -> status ACTIVE and provider sync: IYZICO creates the sub-merchant (`subMerchantExternalId` =
organization id; 2002 -> read the existing one by external id and update it), stores `subMerchantKey`, row ACTIVE;
TEST stores `TEST-SUBMERCHANT-<org>`. A later IBAN or profile change is re-reviewed and then sent with `PUT`. iyzico
error -> SYNC_FAILED with "iyzico: {errorMessage}" for the admin, retry button. "Reddet" needs a reason.

2.5 Waylo's own sub-merchant: organisations listed in `waylo.payments.platform-organization-ids` (default the flight
seller `FLIGHT_SELLER_ORGANIZATION_ID`, "Waylo Uçuş Satış") are Waylo itself: an admin fills their profile with
Waylo's company data (the BUS 1 agency values in demo), never withheld (9).

2.6 With IYZICO, `requiresPayoutAccount()` is true: paying an item whose seller has no ACTIVE sub-merchant gives 409
`SUPPLIER_NOT_PAYABLE` "Bu ürünün satıcısı ödeme almaya henüz hazır değil." before anything is sent to iyzico. Admin
organisations list shows "Ödeme alamıyor" for ACTIVE organisations without one.

2.7 `scripts/seed-payout-profiles.py` (admin and partner APIs only, idempotent, `--dry-run`): for every seeded ACTIVE
organisation and the flight seller, a profile with demo data (valid-checksum demo TCKN/VKN, the organisation's
verified IBAN or a valid-checksum demo IBAN), submitted and approved. Run by the architect.
An organisation without a verified IBAN is skipped. `scripts/seed-bank-accounts.py [--payout]` (11.12, D108
follow-up) gives every organisation owned by a seed owner account (hotel, car and bus seed e-mails, passwords from
.env) a valid-checksum demo IBAN verified by the admin, then runs this script: without it only "Waylo Demo Hotels"
was payable and a flight, bus or car in the basket ended in 409 SUPPLIER_NOT_PAYABLE. The flight seller
(FLIGHT_SELLER_ORGANIZATION_ID) has no seed owner; its owner adds the IBAN in the partner panel.

## 3. Paying with the hosted payment page

3.1 API (customer):
- `POST /api/payments/orders/{orderId}/intent` as today; `IntentResponse` gets `checkoutMode`: `TEST_BUTTONS` (TEST)
  or `HOSTED_PAGE` (IYZICO and TEST hosted mode).
- `POST /api/payments/intents/{id}/checkout` {client `WEB|MOBILE`, returnUrl (MOBILE only)} -> 200 {intentId,
  orderId, sessionId, paymentPageUrl, expiresAt}. Same owner, role and order checks as confirm; `TEST_BUTTONS` -> 409
  `CHECKOUT_NOT_SUPPORTED`; confirm on a `HOSTED_PAGE` intent -> 409 `CHECKOUT_REQUIRED`. Every call starts a new
  session and supersedes the open one.
- Buyer data comes from crm (new internal `GET /internal/customers/{userId}/buyer`: first and last name, email,
  phone, billing address, billing city). Missing phone, address or city -> 422 `BILLING_INFO_REQUIRED` {missing[]};
  the screen asks once and saves through crm `PUT /api/customers/me/billing` {phone?, address, city} (crm new
  migration: billing_address, billing_city on customers). identityNumber: the customer's TCKN when crm has one, else
  `11111111111` (iyzico's value when the merchant does not collect it; check in the live run).
- `POST /api/payments/hosted/callback` (public, form field `token`, no JWT; gateway public route) -> completes (3.3)
  and answers 303 to the session's return URL with `?intent=..&order=..&result=success|processing|failed`. The
  query is only a hint; the result page reads the status from the API. The browser arrives with iyzico's Origin (or
  "null"), so the gateway has its own CORS entry for this path that accepts any origin, above '/**' (11.12: without
  it the gateway answered an empty 403 and the phone showed "erişim reddedildi"; the payment itself completed through
  the session poller).
- The result page polls `GET /api/payments/orders/{orderId}` (exists).

3.2 Table `payment_checkout_sessions` (new migration): id (= iyzico conversationId), intent_id, provider,
provider_token unique, client, return_url, status `OPEN | COMPLETED | FAILED | EXPIRED | SUPERSEDED`, failure_code,
created_at, expires_at (30 min), completed_at. Basket: basketId = intent id; one basket item per order item whose
part of this payment is above 0: id = orderItemId, name = the item's description (max 255), category1 "Konaklama" |
"Uçak bileti" | "Otobüs bileti" | "Araç kiralama", itemType VIRTUAL, price = the item's charged part plus its D81
service fee part (so items add up to the intent amount), subMerchantKey, subMerchantPrice (4.1). A 0 TL item stays
out of the basket and gets the item ref `ZERO-ITEM-<orderItemId>`; the adapter skips approve and refund for it.
`PaymentProvider.ItemAllocation` gets the basket price; the port asserts that the allocations add up to the amount.
enabledInstallments [1] (single payment, taksit is a later user decision). Amount >= 100.000 TL -> 422
`AMOUNT_ABOVE_PROVIDER_LIMIT` "Bu tutarda tek ödeme şu an alınamıyor, sepeti bölerek deneyin." before calling iyzico.

3.3 Completion (callback and reconciliation share one method, under the intent row lock, idempotent per session):
retrieve by token; verify the response signature; conversationId = session id, basketId = intent id, currency TRY,
price = paidPrice = intent amount, every itemTransaction matches a basket item (itemId, price, subMerchantKey,
subMerchantPrice). Then
- SUCCESS and fraudStatus 1 -> the existing capture path (escrow with `paymentTransactionId` as item ref, ledger,
  markPaid, failed-item refunds), session COMPLETED, intent AUTHORIZED, iyzico fee stored on the intent
  (`provider_fee_amount` = iyziCommissionRateAmount + iyziCommissionFee).
- SUCCESS and fraudStatus 0 -> intent `PROCESSING` (new status, migration widens the check), reconciliation retries.
- FAILURE or fraudStatus -1 -> session FAILED, intent FAILED with iyzico's errorCode; the customer may start again.
- Not finished (any other paymentStatus) -> session stays OPEN until it expires, then EXPIRED.
- Any mismatch or a bad signature -> no capture; cancel the iyzico payment; intent FAILED `PROVIDER_MISMATCH`;
  `payment_reconciliations` row MANUAL_REVIEW.
- markPaid refused (hold expired while paying) -> cancel (same day) or, after midnight, refund every item; intent
  FAILED `ORDER_EXPIRED_REFUNDED`.

3.4 Reconciliation (existing job, same Clock): OPEN sessions older than 2 minutes and PROCESSING intents are
retrieved and completed by 3.3; sessions past expires_at become EXPIRED. This replaces webhooks while there is no
domain and covers a customer who closes the browser after paying.

3.5 Split bill (D87): each share is its own payment with its own session; the basket is the share's allocation
(`share_item_allocations`), item refs stored per row as today. No iyzico feature beyond one payment per share is
needed (closes BLOCKERS B3).

3.6 Screens: web order page PayPanel and the split share pay page: `TEST_BUTTONS` as today; `HOSTED_PAGE` -> button
"Güvenli ödemeye geç", note "Kart bilgileriniz iyzico'nun güvenli ödeme sayfasında alınır, Waylo'ya iletilmez.",
billing form when 422 BILLING_INFO_REQUIRED ("Fatura bilgileri": cep telefonu, adres, il), then
`location.assign(paymentPageUrl)`. New public-to-customer page `/odeme/sonuc`: "Ödemeniz alındı" (link to the order),
"Ödemeniz kontrol ediliyor. Sonucu birkaç dakika içinde burada ve e-postanızda görürsünüz.", "Ödeme tamamlanamadı:
{sebep}. Tekrar deneyebilirsiniz.", "Rezervasyon süresi dolduğu için ödeme iptal edildi. Kartınızdan çekim yapıldıysa
bankanıza göre birkaç iş günü içinde iade edilir.". Mobile: the same buttons and texts; `WebBrowser.
openAuthSessionAsync(paymentPageUrl, Linking.createURL('odeme/sonuc'))`, then the order screen re-reads the order.
The TEST label ("TEST ÖDEME") stays wherever the provider is TEST.

3.7 TEST hosted mode (`waylo.payments.test.hosted=true`, set by a new override `scripts/docker-compose.hosted-test.yml`):
the TEST provider answers `HOSTED_PAGE`; checkout returns `/api/payments/test-checkout/{sessionId}` (payment-service,
public, only in this mode), a plain Turkish page labelled "TEST ÖDEME SAYFASI" with "Başarılı ödeme" and "Reddedilen
ödeme" buttons that POST to the callback; its retrieve answers from the button. Callback, completion,
reconciliation, return URLs and screens are the real code, so the whole flow is testable before iyzico activates the
marketplace.

## 4. After payment

4.1 Amounts per item (snapshot at capture on the escrow item): `supplier_amount` as today (gross minus partner
discount minus commission, minus withholding from 9 when it is built). `provider_settled_amount` = subMerchantPrice =
min(supplier_amount, basket price x (1 - `waylo.payments.iyzico.fee-reserve-rate`, default 0.05)), 0 for TEST. When
a PLATFORM-funded discount (promo, "Puan indirimi", open-ticket coupon) leaves less than the supplier's share in the
item, the rest (`supplier_amount - provider_settled_amount`) is paid from Waylo's payout wallet (PAYOUT-CONTRACT,
manual payout) and shown to the partner as "Waylo tarafından ödenecek".

4.2 Release (redemption, ticketing, no-show): approve every item ref of the item (split: every row); ledger as today
plus SUPPLIER_PAYABLE -> SUPPLIER_PAID for `provider_settled_amount` ("iyzico aktarımı"). The payout wallet and its
reconciliation count only `supplier_amount - provider_settled_amount` (TEST unchanged because it is 0). Partner
earnings show both parts.

4.3 Refund of a HELD item: refund each item ref for its charged part. Refund of a RELEASED item (airline cancel after
ticketing): disapprove, then refund; when iyzico refuses because the money already left, the item gets
`REFUND_NEEDS_ADMIN` and the admin order page shows "İade iyzico panelinden yapılmalı" (no silent failure).
Service-fee refund (ServiceFeeRefundService): a partial refund on the flight item's ref (the fee is inside that
basket item, 3.2), never a whole-payment refund.

4.4 Whole-payment cancel (port `cancel`): `/payment/cancel` the same day, otherwise refund every item ref.

4.5 Open ticket (BUS 10.2, the platform keeps the whole charge): before approval the item is moved to Waylo's own
sub-merchant with `PUT /payment/item` (Alt Üye / Hak Ediş Güncelleme) and then approved; the bus company gets
nothing, as today.

## 5. Ledger and admin

- Ledger accounts as today plus the use of SUPPLIER_PAID (4.2). The iyzico fee is stored on the intent and listed in
  the admin reconciliation view ("iyzico kesintisi"); booking it as a ledger cost is later.
- Admin "Ödemeler" reconciliation lists PROCESSING intents, MANUAL_REVIEW rows and REFUND_NEEDS_ADMIN items.

## 6. Errors (customer texts)

`SUPPLIER_NOT_PAYABLE` (2.6), `BILLING_INFO_REQUIRED` "Ödeme için fatura bilgileriniz gerekiyor.",
`AMOUNT_ABOVE_PROVIDER_LIMIT` (3.2), `CHECKOUT_REQUIRED` and `CHECKOUT_NOT_SUPPORTED` (screen bug, generic text),
`PROVIDER_UNAVAILABLE` (iyzico unreachable or 5xx) "Ödeme sağlayıcısına şu an ulaşılamıyor, birkaç dakika sonra tekrar
deneyin.", a card failure shows iyzico's `errorMessage` (already Turkish with locale tr).

## 7. Tests (written by workers, run by the architect)

- Unit, recorded JSON (no network): request signature vector (algorithm verified live 08.12): secret
  `sandbox-test-secret-key`, apiKey `sandbox-test-api-key`, rnd `123456789`, path `/payment/bin/check`, body
  `{"locale":"tr","binNumber":"589004","conversationId":"waylo-vector"}` -> signature
  `cfa12fd348ee2ea50eb15881caaa936089da7f836bc53dc3d9df095b19a8591b`, header `IYZWSv2 YXBpS2V5OnNhbmRib3gtdGVzdC1hcGkta2V5
  JnJhbmRvbUtleToxMjM0NTY3ODkmc2lnbmF0dXJlOmNmYTEyZmQzNDhlZTJlYTUwZWIxNTg4MWNhYWE5MzYwODlkYTdmODM2YmM1M2RjM2Q5ZGYwOTVi
  MTlhODU5MWI=` (one line); response signature vector from the docs: secret `sandbox-qaIiLIxhjMgx3LSKIVvp6j17NunHOFtD`,
  `22416032:TRY:basketId:conversationId:10.5:10.5` -> `836c3a6c8db86c81043f2ca74edb13518b54a813f454f8dd762f0dd658610173`;
  trailing zeros (`10.50` signs as `10.5`, `50.00` as `50`); basket mapping (fee inside the
  flight item, 0 TL item left out, sum = price, ZERO-ITEM refs, cap from 4.1); completion matrix of 3.3 (success,
  review, failure, mismatch, bad signature, hold expired, second callback idempotent, callback and reconciliation at
  once); approve 5064 as success; refund after release; cancel after midnight; sub-merchant create, 2002 recovery,
  update; validation of 2.2; start-up refusal of 1; return URL allow-list.
- payment-service Testcontainers IT: the hosted path end to end with a stub provider (intent -> checkout -> callback
  -> escrow -> release -> approve call recorded -> refund).
- Web/mobile pure helpers: result page state from the payment status, billing form validation, return URL.
- Live (architect): `scripts/docker-compose.hosted-test.yml` + a Playwright spec through "Güvenli ödemeye geç" ->
  TEST page -> `/odeme/sonuc` -> order CONFIRMED, decline path, split share. When iyzico activates the marketplace:
  `scripts/test-iyzico.py` (seed-payout-profiles, sub-merchant keys, a hotel + flight order paid on the iyzico sandbox
  page with 5526080000000006 through Playwright, approve at redemption, refund, fee refund) with
  `scripts/docker-compose.iyzico.yml`.
- Expected live outcome per step (traced from code 11.12; the script prints status, error and message of every non-2xx):
  - [x] intent 200/201, `checkoutMode` HOSTED_PAGE; checkout 200 with `paymentPageUrl`; 422 `BILLING_INFO_REQUIRED` once, then 200.
  - [x] Paid on the hosted page, callback + retrieve: intent AUTHORIZED, one escrow item per non-zero basket item, all HELD,
        `providerItemRef` = iyzico `paymentTransactionId` (0 TL items `ZERO-ITEM-<orderItemId>`).
  - [x] payment-service calls `markPaid` (hold confirm): order PENDING -> CONFIRMED, vouchers created for non-DUFFEL items.
        A hotel confirm rejection cancels the iyzico payment (`/payment/cancel`) and the intent stays unpaid.
  - [x] Refund in the live test: NOT `/items/{id}/cancel` (that is the DUFFEL flight cancel, body `quoteId`, 409
        `CANCEL_NOT_AVAILABLE` for any other item). A hotel is refunded through the whole-order cancel
        `POST /api/orders/{id}/cancel` (200, order CANCELLED).
  - [x] Whole-order cancel of a single hotel item, FREE_CANCELLATION or FREE_UNTIL before the deadline: escrow `cancel` ->
        `FULL_REFUND` -> item HELD -> REFUNDED, iyzico `POST /payment/refund` with the item's `paymentTransactionId` and
        `price` = charged (net) amount (never `/payment/cancel`), ledger refund row, intent -> REFUNDED, hotel hold released,
        vouchers voided, `cancelOutcome` REFUND. NON_REFUNDABLE, or after the service start / deadline: item HELD -> RELEASED
        (`CANCEL_NO_REFUND`), iyzico `item/approve`, no refund, intent RELEASED. The test hotel must have a refundable policy.
  - [x] Approve at redemption (partner scans the voucher inside its validity window): order item voucher ACTIVE -> REDEEMED,
        escrow `release` -> iyzico `POST /payment/iyzipos/item/approve {paymentTransactionId}` (5064 counts as success), item
        HELD -> RELEASED, ledger release + provider settlement row, intent RELEASED (all items) or PARTIALLY_RELEASED. An
        approve failure rolls the voucher back to ACTIVE (503/422).
  - [ ] Hotel + flight order, hotel item cancelled alone (D105, ITEM-CANCEL-CONTRACT): `GET .../items/{hotelItemId}/cancel-quote` then
        `POST .../items/{hotelItemId}/cancel` (no body needed): 200, `refundTry` = charged amount, iyzico `POST /payment/refund` on the hotel's
        `paymentTransactionId` only, hotel item REFUNDED, intent PARTIALLY_REFUNDED, order stays CONFIRMED, flight untouched (whole-order cancel
        still answers 422 `ESCROW_ALREADY_RELEASED`). A second call: 409 `ALREADY_CANCELLED`. Flight is cancelled by its own quote/`quoteId` cancel;
        when the last active item is cancelled the order ends CANCELLED.
  - [x] Open gap closed by D105: a single hotel/car/bus item of a multi-item order has a customer cancel (`OrderItemCancelController`).
- Live result 11.12 (iyzico sandbox marketplace, scratch iyzico-run2.sh, three orders paid on iyzico's hosted page with the
  test card, hotels of the one seeded organisation that has hotels and an ACTIVE sub-merchant):
  - A single refundable hotel, whole-order cancel: AUTHORIZED, CONFIRMED, iyzico `/payment/refund` success, intent and
    item REFUNDED (12/12 steps).
  - B two hotels in one order, D105 item cancel of the first: quote without id (refund 2.720 TL), cancel 200, iyzico
    `/payment/refund` success on that item only, intent PARTIALLY_REFUNDED, items HELD + REFUNDED, order CONFIRMED (13/13).
    The hotel + flight variant needs a ticketed flight item from a flight seller with a sub-merchant (not seeded).
  - C partner scan (voucher window opened in the local database): redeem 200, iyzico `/payment/iyzipos/item/approve`
    success, item and intent RELEASED (15/15).

## 8. Flyway and routes

payment-service: V17 is reserved for the Duffel work (SUPPLIER_SETTLEMENT); this contract starts at V18 (the
architect renumbers before commit if V17 stays unused). crm: next free (V9). Gateway: public `POST
/api/payments/hosted/callback` and `GET /api/payments/test-checkout/**` (only effective in the TEST hosted mode),
partner `/api/partner/organizations/*/payout-profile/**`, admin routes of 2.4; INFRA-REVIEW public route list and
`scripts/check-gateway-routes.py` stay green.

## 9. E-ticaret stopajı (D97, built after 1-8 run live)

Law: KVK 15/1-(h) and GVK 94 as amended by 7524 sayılı Kanun md. 33; rate 1 % from 01.01.2025 (9284 sayılı CK, RG
22.12.2024); 330 Seri No.lu GVGT (RG 31.12.2024). GİB özelgesi 16.06.2025 (İstanbul GİB, "Seyahat Acentalarının
Elektronik Ticaret Kapsamında Yapılan Ödemelerde Tevkifat Yükümlülüğü"): an online travel agency that provides the
electronic environment for others' services is an "aracı hizmet sağlayıcı" and withholds on its payments to them.
- Who: payments to hotel, car and bus partners for sales through Waylo. Not: Waylo's own organisations (2.5), partners
  marked EXEMPT by an admin with a document (Tebliğ md. 6: no commercial tax liability, GVK 9/1-10 esnaf muaflığı,
  mükerrer 20/B; the document is stored as exemption_document_id).
- Base: the seller's sale price without KDV and konaklama vergisi (gross minus partner-funded discount, split with the
  item's tax rates as TAX-ADMIN does); commission, service fees and bank costs are not deducted from the base (Tebliğ
  md. 5). Amount = round(1 % x base, 2, half up), snapshot on the escrow item at capture, deducted from
  `supplier_amount` and so from `subMerchantPrice`; `withholdingTax` sent per basket item for iyzico's reports.
- Ledger: new account WITHHOLDING_TAX_PAYABLE credited at release. Refund before release: nothing withheld.
  A refund after the month was declared is not corrected (GİB).
- Admin "Stopaj raporu" per month: partner, VKN/TCKN, unvan, base, withheld, CSV for the muhtasar ve prim hizmet
  beyannamesi (due by the 26th of the next month).
- Rate is a dated row (valid_from 2025-01-01, 0.01, source note), a new rate is a new row.

9.1 Build rulings (D99, architect 08.12 20:30)
- Base source: package-booking computes `withholdingBase` per HOTEL/CAR/BUS item at capture (seller sale price after
  the partner-funded discount, without KDV and konaklama vergisi, with the same split it uses for the item's tax lines)
  and sends it on the escrow item; FLIGHT items send null. payment decides who is withheld: not the platform
  organisations, not payout profiles with `withholding_status = EXEMPT`; it applies the dated rate, rounds per item
  (2 decimals, half up) and snapshots `withholding_base`, `withholding_rate`, `withholding_tax_amount` on the escrow
  item. The escrow split check includes the withheld amount. The TEST provider withholds the same way (tax rule, not
  a PSP rule).
- Tax point: the release. The ledger books WITHHOLDING_TAX_PAYABLE at release; the report month is the release month
  (Europe/Istanbul). Refund before release: nothing. Refund after release in the same calendar month: a reversal row
  and `withholding_reversed_at`; in a later month: no correction.
- API (ADMIN role like the other admin money screens; FINANCE_READ stays the partner-side permission):
  `GET /api/admin/withholding-tax?month=YYYY-MM` -> {month, dueDate (26th of the next month),
  totalBase, totalWithheld, rows: [{organizationId, legalTitle, taxIdType VKN|TCKN, taxId, itemCount, base,
  withheld}]}; `GET /api/admin/withholding-tax.csv?month=YYYY-MM` -> UTF-8 with BOM, `;` separated, decimal comma,
  columns Unvan;VKN/TCKN;Matrah;Stopaj;Kalem sayısı, file `stopaj-YYYY-MM.csv`. The full tax id appears only in this
  report, never in logs. Partner earnings items carry `withholdingTaxAmount` ("Stopaj (%1)") next to the net payout.
- iyzico: `withholdingTax` per basket item = the snapshot amount (reporting); `subMerchantPrice` is already net.
- Flyway: payment V21 (rates table with the 2025-01-01 row, escrow columns, ledger account); package-booking V25 only
  if a column is needed.
- Built (08.12): package-booking sends `withholdingBase` on the internal order item (no column, V25 not needed);
  payment `WithholdingTaxService`; never withheld besides `platform-organization-ids`:
  `waylo.payments.withholding.excluded-organization-ids` (default Waylo Arşiv `5a1e7a2c-...0001` plus
  `WAYLO_WITHHOLDING_EXCLUDED_ORGANIZATION_IDS`, compose fills it with `FLIGHT_SELLER_ORGANIZATION_ID`), so the TEST stack
  excludes them without changing `platform-organization-ids`. Split bill: the item's withholding is spread over its rows
  pro rata (last row takes the rest). A same-month reversal hook exists on the released-item refund path
  (`EscrowService.reverseWithholdingIfSameMonth`); today only DUFFEL items are refunded after release, so a HOTEL,
  CAR or BUS refund after release (admin path) needs the reversal wired in when that path is built.
- Built (09.12): open ticket: a CANCEL_OPEN_TICKET item is never withheld (snapshot marked reversed, no ledger row) and
  is no payout either (wallet queries and partner earnings totals skip it); the item later paid with the coupon is
  withheld at its release like any other. An item without tax lines (sold at gross while pricing was down) fetches them
  from `POST /internal/pricing/tax-lines` (service-auth, package-booking caller) right before the base is computed;
  without an answer the base is the sale price and a WARN is logged once per item.

## 10. Lanes

- `iyzico-arka` (Opus): 1, 2 (backend, 2.7), 3.1-3.5 and 3.7 backend, 4, 5, 6, 7 backend tests and
  `scripts/test-iyzico.py` (py_compile only), crm billing fields, gateway, INFRA-REVIEW.
- `iyzico-ekran` (Sonnet): 2.3 and 2.4 screens, 3.6, 3.7 screens side, the Playwright spec, web/mobile helper tests.
  /frontend-design. Field names as in this contract; when unsure ask `iyzico-arka` and fox.
- 9 is a later lane.

## 11. Later

Webhook (`X-IYZ-SIGNATURE-V3`, needs a domain), installments, saved cards, the iyzico fee as a ledger cost, corporate
invoices (fatura türü kurumsal), live keys (user decision, allow-live).
