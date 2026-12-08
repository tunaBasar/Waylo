# USER-DECISIONS-0812 contract (phase A of the 08.12 user decisions)

Source: user answers of 08.12 11:16 to the K1-K27 decision menu, logged as D63-D89 (local DECISIONS_LOG.md). This file
covers the first, independent slices. Later slices get their own contracts: TAX-ADMIN (D64), LOYALTY (D66),
BUS-COMPLIANCE (D69 open ticket, D82), FLIGHT-AGENT (D81), GOOGLE-SIGNIN (D74), SUPPORT-HOURS (D83),
LEGACY-ARCHIVE (D76).

Rules for every section: follow the Agent working rules in CLAUDE.md; Turkish user texts with correct letters; new
Flyway migrations only; one bean constructor per class; compose files get added lines only; write tests but never run
them (static checks only: compile, tsc, eslint); never commit; touch only the files your section needs.

## 1. Cancellation numbers for flight, car and bus (D67-D71)

Today `waylo.cancellation.{flight,car,bus}.*` is unset, so `CancellationPolicyResolver` (package-booking-service)
falls back to FREE_CANCELLATION: free until the departure or pickup minute, even after online check-in (F33/F42).

1.1 Platform defaults in `package-booking-service/src/main/resources/application.yml` (env can override, so every
environment gets them without compose changes):

| Vertical | policy | free-hours-before | Customer meaning |
|---|---|---|---|
| FLIGHT | FREE_UNTIL | 24 | free until 24 h before departure, no refund after |
| CAR | FREE_UNTIL | 24 | free until 24 h before pickup, no refund after |
| BUS | FREE_UNTIL | 12 | full refund until 12 h before departure (legal minimum, Karayolu Taşıma Yön. md. 36/8) |

Orders keep the snapshot taken at booking (existing behaviour), so old orders are unchanged. Hotels unchanged.
The 6-month open ticket for bus requests after the 12 h deadline is NOT part of this slice (BUS-COMPLIANCE).

1.2 No cancellation after flight check-in. When any FLIGHT item of an order has a completed online check-in, the
customer cancel (`POST /api/orders/{id}/cancel`) answers 409 `CHECKED_IN_NOT_CANCELLABLE` with
"Check-in yapılmış bir uçuş içeren sipariş iptal edilemez." Find how the order screens already learn the check-in
state ("Check-in yapıldı, koltuk 3A" on web and mobile) and reuse the same source on the server: an existing internal
call or event first; if none fits, add an internal read in checkin-service behind the signed service token like the
other `/internal` routes (gateway must not expose it). Web and mobile hide "Siparişi iptal et" for such orders and
show "Check-in yapıldı, bu uçuş artık iptal edilemez."

1.3 Labels: the order card and the offer/quote texts for flight, car and bus must state the real deadline in
Istanbul time ("27.11.2026 11:45 saatine kadar ücretsiz iptal", after it "İade edilmez (ücretsiz iptal süresi
geçti)"), never "kalkışa kadar". Reuse `frontend/src/lib/cancellation.ts` and `mobile/src/features/format.ts`.

Done when: resolver unit tests cover the three defaults and an env override; cancel of a checked-in flight order is
409 with the Turkish text (service test); web and mobile unit tests for the hidden button and the labels.

1.4 (added 08.12 after the first slice) Offer and quote texts before booking. The flight, car and bus result cards,
the offer/detail panels and the cart show the platform rule before the customer books: "Kalkıştan 24 saat öncesine
kadar ücretsiz iptal" (flight), "Teslimden 24 saat öncesine kadar ücretsiz iptal" (car), "Kalkıştan 12 saat öncesine
kadar tam iade" (bus; BUS-COMPLIANCE adds the open-ticket sentence). The numbers come from a new public read
`GET /api/cancellation-policies` (package-booking-service, gateway route, cacheable) that returns the effective
platform configuration per vertical, so web and mobile never hard-code them. A dated offer also shows the computed
deadline in Istanbul time when it is known ("27.11.2026 11:45'e kadar ücretsiz iptal").
Done when: controller test for the endpoint (values follow the configuration), web and mobile unit tests for the card
texts with and without a known date.

## 2. Default commission per vertical (D63)

2.1 `scripts/seed-demo.py`: idempotently ensure vertical default rows (`supplierOrganizationId` null) HOTEL 0.1000,
CAR 0.1000, BUS 0.0800 through `POST /api/admin/commission-rates` (skip a vertical that already has a current
default). FLIGHT gets no default (D81, service fee instead); existing organisation rows stay.
2.2 Admin payments page (`frontend/src/app/admin/payments/page.tsx`): if the vertical defaults are not already
listed, show them in their own small table "Varsayılan oranlar (tüm işletmeler)" with Turkish vertical names. The
organisation page prefill (`frontend/src/lib/commission.ts`) already reads them; keep it.

Done when: seed function unit-testable or covered by an existing seed test pattern; web unit test for the table.

## 3. Admin e-mail on a new payout request (D78)

There is no PAYOUT_REQUESTED event today (only PAYOUT_PAID / PAYOUT_FAILED). payment-service publishes
`PAYOUT_REQUESTED` (organization name if known, amount, currency, payout id) through the same outbox path as the
existing payout events; notification-service sends one e-mail per admin recipient: subject "Yeni hakediş talebi",
body with organisation, amount in Turkish money format ("5.000,00 TL") and the admin link `/admin/payouts`.
Recipients: `waylo.notifications.admin-emails` (env `WAYLO_ADMIN_NOTIFY_EMAILS`, comma list). If empty, use an
existing auth-service way to list active ADMIN users if one exists; otherwise log one INFO line and send nothing.
Idempotent by eventId like the other listeners (F3).

Done when: publisher and listener unit tests (recipient list empty, one, two; duplicate event ignored).

## 4. Sender display name (D84)

notification-service sends every mail as `Waylo <configured address>`: `waylo.mail.from-name: ${MAIL_FROM_NAME:Waylo}`
used by every sender path. The address stays configurable as today. Unit test on the built message.

## 5. E-mail codes instead of links (D72)

auth-service today: verification link valid 24 h (`GET /api/auth/verify?token=`), reset link valid 1 h, e-mail
change confirmation link (`pending_email`).

5.1 One code mechanism for three purposes (VERIFY_EMAIL, RESET_PASSWORD, CHANGE_EMAIL): 6 random digits from
SecureRandom, stored only as an HMAC-SHA256 hash keyed by a server secret from configuration (never the plain code,
never logged), valid 15 minutes, at most 5 wrong attempts per code (then the code is dead and the user must request a
new one), only the newest code of a user and purpose is valid, resend allowed after 60 s (else 429
`CODE_RESEND_TOO_SOON` with the seconds left), constant-time comparison. New Flyway migration.
5.2 Endpoints (public ones stay under the rate-limited `/api/auth/**` gateway route):
- `POST /api/auth/verify-email {email, code}`: verifies and returns the same body as login (the user is signed in).
- `POST /api/auth/resend-verification {email}`: sends a new code (always 200 for unknown e-mails, no enumeration).
- `POST /api/auth/forgot-password {email}`: sends a reset code (always 200).
- `POST /api/auth/reset-password {email, code, newPassword}`: sets the password, revokes all refresh tokens.
- E-mail change: the confirmation step takes the code sent to the new address instead of a link.
Errors in Turkish: wrong code "Kod hatalı. {n} deneme hakkınız kaldı.", dead or expired code "Kodun süresi doldu,
yeni kod isteyin.". `GET /api/auth/verify?token=` keeps working for links sent before the switch (24 h) and is marked
deprecated; no new links are sent.
5.3 Mails (notification-service): the code large and spaced, "15 dakika geçerli", no link, Turkish, display name D84.
5.4 Web: register leads to `/verify?email=` with a 6-box code input (paste of all 6 digits works, numeric keyboard),
"Kodu tekrar gönder" with a 60 s countdown, success signs the user in; login of an unverified account offers the
same screen; "Şifremi unuttum" asks the e-mail, then code + new password on one screen.
5.5 Mobile (Expo): the same three screens (`mobile/src/app/verify.tsx` today reads a link token), numeric keyboard,
`textContentType="oneTimeCode"` / `autoComplete="one-time-code"`.
5.6 Update every test and script that reads a verification or change link from Mailpit to read the code instead:
`mobile/e2e/mobile-web.spec.ts`, `scripts/test-email-change.py`, Playwright helpers under `frontend/e2e`, any other
match of `verify?token` / reset links.

Done when: unit tests for code life cycle (expiry, attempts, newest-only, cooldown, hash only), controller tests,
web unit tests, mobile jest tests, updated e2e helpers.

## 6. Remember me (D73)

6.1 Login body gets `rememberMe` (default false). Refresh token lifetime: true = 30 days, false = 12 hours. The choice
is stored on the refresh-token family (new Flyway migration, existing rows keep their expiry and count as true) and
every rotation issues the next token with the family's lifetime. Access token stays 15 minutes.
6.2 Web login: checkbox "Beni hatırla", unchecked by default. Checked: tokens in localStorage (today). Unchecked:
sessionStorage, so closing the browser ends the session; `frontend/src/lib/api.ts` refresh and logout must read and
clear the right storage; switching accounts must not leave the other storage filled.
6.3 Mobile always sends `rememberMe: true` (SecureStore, 30 days). Google sign-in (later) reuses the same flag.

Done when: rotation keeps lifetime per family (service test), web unit tests for both storages, mobile jest.

## 7. Money screens for owners and managers only (D75)

Today HOTEL_STAFF sees earnings and withdrawable balance because payout reads need RESERVATION_READ
(`payment-service/.../PayoutAccess.java`, `auth-service/.../AccessService.java`).
7.1 New permission FINANCE_READ: ORGANIZATION_OWNER, HOTEL_OWNER, HOTEL_MANAGER; not HOTEL_STAFF. Payout, balance,
earnings and bank-account reads in payment-service check FINANCE_READ. RESERVATION_READ and RESERVATION_REDEEM stay
as they are (staff keeps orders, guest names, voucher redemption).
7.2 Partner web: staff does not see "Kazançlar", "Hakediş" or "Banka hesabı" in the navigation or on the overview;
opening those URLs shows "Bu sayfayı yalnızca işletme sahibi ve yöneticisi görebilir." Order screens hide commission
and net-earning figures from staff; the customer price stays.

Done when: AccessService tests for each role, PayoutAccess tests, web unit tests for nav and the 403 text.

## 8. Login and register background (D89)

`frontend/src/components/VideoBackground.tsx` plays 8 local videos without a recorded licence (B8). Replace it on the
login and register pages with one still landscape photo that already has a licence record in the repository
(CREDITS.md / the media manifests), shown with the D45 credit caption (author and licence), same layout and theme
support (light and dark). Remove the video code path and every reference to `/videos/travel-*.mp4`; do not delete the
local video files (gitignored, the user decides). Mobile login has no video; leave it.

Done when: web unit test for the caption and no video element; tsc and eslint clean.
