# Short voucher code (D140, 01.01.2027)

Asked by z1, z2, z3, y6 (GECE 131): the QR payload `WAYLO1:<voucherId>:<22 chars>` cannot be typed by hand. A customer
whose phone died cannot be served. Smallest solution: a second, short code of the same voucher, typed on the same redeem
screen. Everything after the lookup (supplier, status, window, escrow, car pickup, bus arrived) stays exactly as today.

## 1. The code
- 8 characters from `23456789ABCDEFGHJKMNPQRSTUVWXYZ` (31 signs: no 0/O, 1/I/L), shown as `ABCD-EFGH`.
- Derived like the long code: `HMAC-SHA256(waylo.voucher.secret, "short:" + voucherId)`, first 8 signs of the bytes
  mapped to the alphabet. Re-derivable for the owner, not guessable without the secret. About 39 bits.
- Stored only as a keyed hash: `HMAC-SHA256(waylo.voucher.secret, "short-hash:" + 8 signs)` hex in
  `vouchers.short_code_hash` (V55 package-booking, nullable, index, **not unique**). A plain SHA-256 would be reversed by
  trying all 31^8 codes in minutes by anyone who sees the table. Never logged, like the long code.
- Existing vouchers: a startup backfill in package-booking fills the null hashes of ACTIVE vouchers in batches (the
  secret is needed, so SQL cannot). New vouchers get it at creation.

## 2. Redeem
- `POST` redeem takes the same `payload` field. If it is not a `WAYLO1:` payload, it is normalized (upper case, spaces
  and dashes removed) and, when 8 signs of the alphabet, looked up as a short code: hash match **and** the item's
  supplier is the calling organization, any status. Then the normal answers as with the QR (ALREADY_REDEEMED with the
  time, VOID, NOT_YET_VALID, EXPIRED) and the same one transaction.
- Two hits in one organization (chance about N^2 / 1.7e12): the single ACTIVE one wins; `AMBIGUOUS_CODE` 409 ("Bu kısa
  kod birden fazla rezervasyona uyuyor, QR kodu okutun.") only for two ACTIVE ones.
- No match: 422 `INVALID_VOUCHER` as today.
- Limits. The existing failure limiter stays for both forms: more than 30 failed redeems of one organization in a fixed
  one-minute window answer 429 TOO_MANY_ATTEMPTS (Redis key per org and minute, expires after 90 s). It checks before it
  counts and fails open, which is fine for the 128-bit long code only. The short code adds its own counter that is
  taken **before** the lookup with one atomic INCR: at most 10 short-code tries per organization and minute, the 11th and
  every parallel one beyond answer 429, and it **fails closed** (Redis down: 503 "Kısa kod şu an kullanılamıyor, QR kodu
  okutun"). With 10 a minute a company with 1,000 active vouchers hits a random valid code with a chance of about 1 in
  60 million per day.
- A short code never reaches another company's voucher: the supplier filter is part of the lookup, so the answer for
  another company's code is 422 INVALID_VOUCHER, not WRONG_SUPPLIER (no oracle).

## 3. Screens (web and app twins, texts through t(), English in both en.json)
- Customer voucher/ticket (web order page, app order and offline ticket): under the QR "Kısa kod: ABCD-EFGH" with
  "QR okunmazsa görevliye bu kodu söyleyin." The app stores it with the offline ticket.
- The customer's booking document (the printable voucher page) shows it under the QR as well.
- Partner redeem page: the input label becomes "QR kodu okutun veya kısa kodu yazın", placeholder `ABCD-EFGH`,
  `autocapitalize=characters`, no other change.
- Boarding page (bus conductor): a field "Kısa kodu yazın" above the list; it calls the same redeem, so the passenger is
  found and ticked (one passenger) or his booking opens with "Hepsi bindi" (several), exactly as after a scan.
- Car desk rental card: a "Teslim et" button on the card asks for the code (QR or short) and calls the same redeem with
  the optional pickup km and fuel, so the desk can hand over a car without the scan page.
- `VoucherResponse` gets `shortCode` (customer view only, like `payload`). No partner response carries it.

## 4. Not in scope
- No change to the long code, the QR, the validity windows or who may redeem.
- No SMS or e-mail of the code (the order mail can take it later, a separate decision).
