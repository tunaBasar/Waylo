# MONTH-END-CONTRACT (D136): month end for Waylo's accountant

Read side only. Nothing here moves money or changes a money rule. The only write is the reconciliation note (section 4).

## 1. Statement per company and month (`/admin/month-end`)
`GET /api/admin/month-end?month=YYYY-MM`, `GET /api/admin/month-end.csv?month=YYYY-MM`, ADMIN only.
The month runs in Europe/Istanbul. There is one row per company and currency:

| Column | Source |
|---|---|
| Açılış | SUPPLIER_PAYABLE ledger (credit − debit) of the company's items + payout ledger `payable_delta`, everything before the 1st |
| Satış, Komisyon, Stopaj | escrow items released in the month (`charged_amount`, `commission_amount`, `withholding_tax_amount`), shown only for information |
| Serbest kalan hakediş | SUPPLIER_PAYABLE credits in the month |
| Hesaptan düşülen | SUPPLIER_PAYABLE debits in the month (provider transfers, reversals) |
| Düzeltme | payout ledger ADJUSTMENT_DEBIT / ADJUSTMENT_CREDIT in the month |
| Ödemeye ayrılan | −(RESERVE + RESERVE_RELEASE) in the month |
| Ödenen | payouts PAID in the month (for information, the balance moved at the reservation) |
| Kapanış | açılış + serbest kalan − düşülen + düzeltme − ödemeye ayrılan; Ödenecek = max(kapanış, 0), Borç = max(−kapanış, 0) |

- **Row check (running month):** the closing must equal what the company itself sees on "Kazançlar". That value comes from PayoutBalanceService (the payout code, not a copy): payable + released still in holdback. A difference marks the row red and names both amounts (`partnerBalance`, `balanced`). A closed month is not compared, because that balance is of today. This check costs one balance read per company, the only part that is not constant.
- **Total check:** the sum of all companies is compared with the whole SUPPLIER_PAYABLE ledger without the join. A ledger row without an escrow item breaks it, and the page then says "tutmuyor". This is the same rule as the payout reconciliation `released == ledger`.
- **Open month:** a month that is not over yet is marked (`monthOpen`).
- **Missing tax data:** a company without a payout profile, legal title or VKN/TCKN is marked red and gets a link to the payout data.
- **CSV:** UTF-8 with BOM, `;`, decimal comma. Typed texts are formula safe (leading `= + - @`).
- **Print:** the page itself prints (browser print).
- **Detail:** `GET /api/admin/month-end/detail?month=&organizationId=` lists the items released in the month, in time order: satış − komisyon − stopaj = hakediş. It also lists the payout ledger rows of the month.
- **Queries:** the number of statements does not depend on the number of companies (6 per statement for a closed month, tested with 20 and 200 companies).

## 2. Who waits for money
`GET /api/admin/month-end/waiting` lists every company whose current closing is above 0, whether it asked or not. Per company it gives:
- **Since:** the release date of the oldest credit still open. The newest credits are counted first, up to the open amount.
- **Days:** business days since then (Monday to Friday, public holidays are not known) against the promised 7. More than 7 is marked late.
- **Status:** bank account status, payout profile status, and the open payout request if there is one.

Nothing is paid automatically.

## 3. Order summary in "Hesap hareketleri"
The summary uses readable Turkish words for every ledger row and explains how the numbers are made:
- **Commission:** computed on the gross amount, taxes included.
- **Withholding:** computed on the amount without VAT and accommodation tax.

Rows are sorted by time.

## 4. Reconciliation
Every kind of finding gets a Turkish explanation and a line on what the employee does about it. A finding can be closed with a note (`POST /api/admin/payment-reconciliation/{id}/notes`, note 3..1000 characters, optional `close`). The note stores who wrote it and when, and never touches money. The list shows the name of the last note's author and the state (open or closed). Flyway V27 `reconciliation_notes`, append only.

## 5. Company names
Admin lists load organizations of every status (ARCHIVED included), so no short id remains where a name exists.

## 6. "Emanette"
A paid item still in escrow says why and until when: release at redemption (check-in or pick-up date) or at ticketing.
