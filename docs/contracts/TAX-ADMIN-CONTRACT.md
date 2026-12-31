# TAX-ADMIN contract (D64)

User decision 08.12 (K2): tax rates get their own admin page, because rates change often in Turkey. Real practice
(accounting and e-invoice software): a rate table with start dates; a change is a new dated row, rows already in
effect are never edited, so old receipts keep their numbers; upcoming changes are scheduled in advance.

Today: `pricing-service` has `tax_rates` (vertical, scope_org_id, tax_type, rate, inclusive, valid_from) and admin
endpoints POST/GET/DELETE `/api/admin/tax-rates`, but no screen edits them and the quote never uses them
(`TaxRateRepository.findActiveForVerticalAndOrg` has no caller, `taxAmount` stays null). The admin campaigns page only
warns "Vergi oranları tanımlı değil". PRICING-CONTRACT §9 keeps its rule: customer prices are tax-inclusive, a missing
rate never blocks a sale, it only hides the breakdown.

Rules for the worker: CLAUDE.md Agent working rules; tests written, never run (static checks only through heavy.sh);
edit files only with the edit/write tools; no commit; new Flyway migrations only; Turkish texts with correct letters.

## 1. Data and rules (pricing-service)

1.1 New migration: `tax_type` limited to `KDV` and `KONAKLAMA_VERGISI` (check constraint; existing rows mapped or
rejected with a clear migration note), new columns `note` (legal source, e.g. "11263 sayılı CK, RG 01.05.2026"),
`created_by`, `created_at`, `updated_by`, `updated_at`. `inclusive` stays true for every row (consumer prices are
inclusive); the API rejects false.
1.2 A row is "in effect" when `valid_from` <= now (Europe/Istanbul). Rows in effect cannot be changed or deleted:
409 `TAX_RATE_IN_EFFECT`, "Yürürlüğe girmiş bir oran değiştirilemez. Yeni tarihli bir oran ekleyin." Future rows can be
changed (new PATCH) or deleted. Two rows with the same vertical, tax type, scope and `valid_from` are rejected (409).
A new row may start in the past only while no row of the same vertical, tax type and scope exists yet (first setup
and seeding); afterwards the start must be today or later (409 `TAX_RATE_BACKDATED`, "Geçmişe dönük oran
eklenemez.").
1.3 Which rate applies: for a quote item, per tax type, the row with the greatest `valid_from` <= the SERVICE date in
Istanbul time (hotel: check-in date; flight and bus: departure; car: pickup), an organisation-scoped row beating the
global row of the same type. Service date, not sale date: a January 2028 stay booked in December 2027 gets the 2028
konaklama vergisi (the %1 rate runs until 31.12.2027, 12059 sayılı CK, RG 28.11.2026).
1.4 Inclusive split: gross G, rates r1..rn of the applicable types. Base B = G / (1 + Σr). Each tax T_i = B × r_i
rounded HALF_UP to kuruş; the base absorbs the rounding so B + ΣT_i = G exactly. Both KDV and konaklama vergisi are
computed on the same base (konaklama vergisi is not part of the KDV base). Example: G = 11.100,00 TL with KDV 10 % and
konaklama vergisi 1 % gives B = 10.000,00, KDV 1.000,00, konaklama vergisi 100,00.
1.5 Quote and preview return `taxAmount` (sum) and `taxLines` [{type, rate, amount}]; the reservation stores both so
the order keeps the numbers of the sale even if the table changes later. No applicable rows: `taxAmount` null, no
lines (today's behaviour).

## 2. Admin page `/admin/tax-rates` ("Vergi oranları")

- Navigation entry in the admin menu; remove the campaigns page warning or turn it into a link to this page.
- One card per vertical (Otel, Uçuş, Araç, Otobüs) and tax type: the rate in effect today, the next scheduled rate
  with its date, and the history (start date, rate, note, who, when).
- "Yeni oran ekle": vertical, tax type, rate in percent ("1" means %1), start date (today or later only), note.
  Future rows show "Düzenle" and "Sil"; rows in effect show neither.
- Example box per vertical: the split of 1.000,00 TL with today's rates.
- Banner for every change scheduled within the next 60 days, e.g. "Konaklama vergisi 01.01.2028'de %1'den %2'ye
  geçiyor. İndirim uzatılırsa bu satırı düzeltin."
- Verticals without rates show "Bu ürün türü için oran girilmedi; fişte vergi dökümü gösterilmez." (since D93 every
  vertical has a KDV row; the text stays for a missing row).

## 3. Seed (dev and demo)

Idempotent through the admin API (new `scripts/seed-tax-rates.py`, called from the existing seed flow if there is one
place for that). A row is skipped when a row with the same vertical, tax type, global scope and start exists.
FLIGHT, BUS and CAR (D93, official texts instead of an accountant), each the first row of its type so the past start is
allowed:
- FLIGHT KDV 0.20 from 2026-01-01, note "2007/13033 s. Karar md. 1/1-a, genel oran %20 (7346 s. CK, RG 07.07.2023);
  yurt içi yolcu taşımacılığı indirimli listelerde yok. Dış hat KDV'den istisna (KDV Kanunu md. 14)".
- BUS KDV 0.20 from 2026-01-01, note "2007/13033 s. Karar md. 1/1-a, genel oran %20 (7346 s. CK, RG 07.07.2023);
  yolcu taşımacılığı indirimli listelerde yok".
- CAR KDV 0.20 from 2026-01-01, note "2007/13033 s. Karar md. 1/1-a, genel oran %20 (7346 s. CK, RG 07.07.2023);
  araç kiralama indirimli listelerde yok".
International flights (only possible through a paid supplier, D94) carry no KDV: the flight quote item says whether
the itinerary is international and the quote then applies no FLIGHT KDV row (built with the Duffel adapter).

HOTEL:
- KDV 0.10 from 2026-01-01, note "KDV Kanunu (II) sayılı liste, konaklama %10".
- KONAKLAMA_VERGISI 0.01 from 2026-05-01 (note "11263 sayılı CK, RG 01.05.2026", the first row of its type, so the
  past start is allowed), then 0.02 from 2028-01-01 (note "%1 indirimi 31.12.2027'ye uzatıldı (12059 sayılı CK, RG 28.11.2026). Yeniden
  uzatılırsa düzeltin"). A not yet started global 0.02 row on another start is moved with PATCH, not doubled.
  Service dates before 01.05.2026 are in the past, so no earlier row is needed.

## 4. Customer side

Order screens (web `/orders`, mobile order detail) and the order confirmation e-mail show "Vergiler dahil" with the
lines, e.g. "KDV 1.000,00 TL · Konaklama vergisi 100,00 TL", only when lines exist. Prices themselves do not change.

## 5. Done when

pricing-service tests: rate selection by service date and scope, in-effect rows immutable, future rows editable,
duplicate start rejected, inclusive split with rounding (sum equals gross), no rows gives null. Web unit tests for the
page logic (current/next/history, banner, example split). Mobile and web order screen tests for the lines.
