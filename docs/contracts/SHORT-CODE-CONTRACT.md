# Short voucher code (D140, 01.01.2027)

Asked by z1, z2, z3, y6 (GECE 131): the QR payload `WAYLO1:<voucherId>:<22 chars>` cannot be typed by hand. A customer
whose phone died cannot be served. Smallest solution: a second, short code of the same voucher, typed on the same redeem
screen. Everything after the lookup (supplier, status, window, escrow, car pickup, bus arrived) stays exactly as today.

## 1. The code
- 8 characters from `23456789ABCDEFGHJKMNPQRSTUVWXYZ` (31 signs: no 0/O, 1/I/L), shown as `ABCD-EFGH`.
- Derived like the long code: `HMAC-SHA256(waylo.voucher.secret, "short:" + voucherId)`, first 8 signs of the bytes
  mapped to the alphabet. Re-derivable for the owner, not guessable without the secret. About 39 bits.
- Stored only as SHA-256 of the 8 signs in `vouchers.short_code_hash` (V?? package-booking, nullable, index, **not
  unique**). Never logged, like the long code.
- Existing vouchers: a startup backfill in package-booking fills the null hashes of ACTIVE vouchers in batches (the
  secret is needed, so SQL cannot). New vouchers get it at creation.

## 2. Redeem
- `POST` redeem takes the same `payload` field. If it is not a `WAYLO1:` payload, it is normalized (upper case, spaces
  and dashes removed) and, when 8 signs of the alphabet, looked up as a short code: hash match **and** the item's
  supplier is the calling organization **and** the voucher is ACTIVE.
- No match: `INVALID` as today (counts in the existing per-organization failure limiter, 429 TOO_MANY_ATTEMPTS as today).
  Two matches in one organization (chance about N^2 / 1.7e12): `AMBIGUOUS_CODE` 409, "Bu kısa kod birden fazla
  rezervasyona uyuyor, QR kodu okutun." Then the normal checks and the same one transaction.
- A short code never reaches another company's voucher: the supplier filter is part of the lookup, so the answer for
  another company's code is INVALID, not WRONG_SUPPLIER (no oracle).

## 3. Screens (web and app twins, texts through t(), English in both en.json)
- Customer voucher/ticket (web order page, app order and offline ticket): under the QR "Kısa kod: ABCD-EFGH" with
  "QR okunmazsa görevliye bu kodu söyleyin." The app stores it with the offline ticket.
- Partner redeem page: the input label becomes "QR kodu okutun veya kısa kodu yazın", placeholder `ABCD-EFGH`,
  `autocapitalize=characters`, no other change.
- `VoucherResponse` gets `shortCode` (customer view only, like `payload`). No partner response carries it.

## 4. Not in scope
- No change to the long code, the QR, the validity windows or who may redeem.
- No SMS or e-mail of the code (the order mail can take it later, a separate decision).
