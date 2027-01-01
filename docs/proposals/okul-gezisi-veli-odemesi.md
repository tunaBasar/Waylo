# Proposal: school trips with parents (o1-okul-gezisi, COMPANY-CUSTOMERS-CONTRACT 4), not built

What the teacher needs (o1, 01.01.2027, 5 of 10): every parent pays his child's share by a link without a Waylo account,
a table who has paid, a refund for one pupil who drops out, a consent form to download, sign and upload, and clarity who
sees the children's data. Today: a group request with an offer and a passenger list (encrypted, masked, operations export,
deleted 30 days after the trip); payment is arranged by operations; "Hesabı bölüştür" works only between Waylo friends.

## A. Parents pay

| Option | What | Effort | Risks |
|---|---|---|---|
| A1 Offline, operations | Operations invoice the school or collect by bank transfer from the school (the school collects from parents itself). Waylo shows only the accepted offer and the list. | 0 to 1 day (texts on the offer page) | None new. The school carries the money risk. Most schools already work like this. |
| A2 Payment link per pupil, no account | Operations (or the teacher) create one link per list row with the share amount. Parent opens it, enters card through iyzico hosted page, no account. Table "ödedi / bekliyor / iade". | 6 to 9 days: new payment kind in payment-service (guest payer, per share intent), crm table of shares, links with a random token and expiry, mails or SMS to parents, refunds per share, reconciliation with the one supplier order | Money of third parties: Waylo collects from people who have no contract with Waylo; distance-sales and KVKK texts need a guest payer version (lawyer). Partial payment: what if 30 of 44 pay by the deadline (the hotel needs the full group). Chargebacks per parent. Card data stays at iyzico. |
| A3 Extend "Hesabı bölüştür" | Allow invited non-friends by e-mail with a one-time code, still with account. | 3 to 4 days | Parents must create accounts (friction the teacher named), 24 hour limit does not fit a school collection of weeks. |

Recommendation: A1 now (say it on the page), A2 only after the lawyer answers who is the contract party for a parent and
with a minimum paid share before Waylo books (for example all shares, or the school pays the rest).

## B. Refund of one pupil

Depends on A. With A1 the school refunds. With A2: cancel the pupil's share according to the offer's change terms (the
offer now carries "Değişiklik koşulları"), refund through iyzico to the same card, the supplier side changes by operations.
Effort inside A2: 1 to 2 days. Risk: the hotel keeps the room price, so the refund may be partial; the terms must say it.

## C. Consent of parents

| Option | What | Effort | Risks |
|---|---|---|---|
| C1 Form to download | A PDF/print template "Veli izin formu" with trip, dates, teacher, emergency phone; the school collects the paper. Waylo stores nothing. | 1 day | None new. The text must be written by the school or a lawyer, not invented by us. |
| C2 Upload signed form per pupil | Parent or teacher uploads a photo or PDF per list row, operations see "var / yok". | 4 to 5 days: file storage with encryption, virus scan, size limits, deletion with the list after 30 days, admin view | Special data of minors and signatures: KVKK explicit consent of the parent, access log, deletion proof. Storage cost. |
| C3 Online consent by link | Parent ticks a consent text on the A2 payment page, stored with time and IP. | 1 to 2 days inside A2 | A legal question whether an online tick replaces the school's written form (the school's rules usually require paper). |

Recommendation: C1 now, C3 together with A2 if built. C2 only if schools ask for it after C1.

## D. Who sees the children's data (today and with the options)

- Today: the customer who made the request (the teacher) and Waylo operations (ADMIN). Rows are encrypted, screens show
  first name, last initial, birth year, masked identity. Full export only for operations. Deleted 30 days after the last day.
- Hotel and bus company: only what operations pass on for the booking (names for rooms and seats, identity for the bus
  manifest), never the whole list file. This should be written on the request page (one sentence, 0.5 day).
- With A2: a parent sees only his own child's row and share, never the list. With C2: signed forms only for operations.
- Needed in all cases: the privacy text (legal lane) must name children's data, the school as the one who gives it, the
  retention of 30 days and the recipients above.

## Also asked by the school, cheap

- Pupils and teachers split, girls and boys: done in topic 1 (age groups, girls, boys, teachers).
- Answer to "Teyit istenen": done in topic 1 (operations ask, the customer answers on the request page).
- Where the participant list appears: written on request and offer (topic 1).

## Decision wanted in the morning

1. A1 only, or A2 with a lawyer question first (who is the contract party for a parent, minimum paid share).
2. C1 template text: who writes it (school, lawyer), Waylo provides the printable page only.
3. Whether the sentence about hotel and bus recipients (D) may go on the request page now.
