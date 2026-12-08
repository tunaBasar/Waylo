# BUS-COMPLIANCE contract (D82, D69 open ticket)

User decision 08.12 (K20-B): "Obilet otobüs bileti satıyor, nasıl yapıyorsa biz de öyle yapacağız", after serious
research. This contract turns the research into product rules. BUS-CONTRACT.md stays the base (domain, documents,
seat inventory); this file adds what a legal online bus ticket agent must do. Not legal advice: a lawyer confirms
before real sales (BLOCKERS D82); dev and demo run with demo agent data.

## 0. Research summary (08.12, sources in DECISIONS_LOG D82)

- Selling bus tickets for companies is passenger-transport agency work and needs an F1 (domestic) or F2 document from
  the Ministry of Transport (Karayolu Taşıma Yönetmeliği md. 5, 6/5). A TÜRSAB licence alone is not enough. An
  internet-only F1/F2 path exists: no 20-company limit, fee 10x (md. 14/5-d).
- The agent may sell only for companies it has an agency contract with, registered on its document (md. 42), only
  for scheduled (tarifeli) carriers and only tickets that match the carrier's declared fares, times and stops
  (md. 42/2). Carrier documents: D1 or B1 (bus, scheduled); D2/B2 (unscheduled) companies are not sellable.
- Agent and carrier are jointly and severally liable for the agent's acts (4925 md. 9, yönetmelik md. 40/1).
- A ticket sold through an agent carries, besides the carrier data, the agent's name, title, address, authorization
  number and tax number (md. 36/3). A sold seat cannot be sold again (md. 36/6).
- Refund (md. 36/8 as amended 16.05.2026): request at least 12 h before departure = full refund; later requests
  until departure = a 6-month open ticket. Obilet issues the open ticket as a coupon usable at every bus company,
  one per purchase, valid 6 months.
- U-ETDS passenger notification is the carrier's duty (md. 40/3-4); the agent must collect correct passenger data
  (TC kimlik no for Turkish citizens, passport number and nationality for foreigners, name, gender, seat, contact,
  disability status) and pass sales and cancellations to the carrier at once.
- Gender seating is not in the regulation; it is each company's sales rule per trip.
- Passenger transport is outside the 14-day withdrawal right, but the seller identity (name, MERSİS or tax number),
  the main features and the total price including taxes must be shown before the contract, and every extra paid
  item needs explicit consent (Mesafeli Sözleşmeler Yönetmeliği md. 2, 5, 18, 19).
- Personal data: security policy, access only for authorised people (md. 40); KVKK consent and retention.

## 1. Agent identity (platform settings)

Admin settings "Acente bilgileri" (one record): trade name ("Waylo Seyahat Acentası" demo), address, F1 document
number, tax office and number, MERSİS number, phone, e-mail. Stored where platform settings already live (or a small
table in bus-service if none), editable by ADMIN only, audited. Dev seed: clearly marked demo values
("F1-DEMO-0001"). Used by sections 5 and 6. Missing values close bus sales with a Turkish admin warning.

## 2. Carrier eligibility

2.1 `TRANSPORT_AUTHORIZATION` gets `authorizationType` (D1 or B1 accepted; D2, B2 rejected with
"Tarifesiz taşımacılık belgesiyle bilet satılamaz.") and `authorizationNumber` (printed on tickets).
2.2 New org-level document `AGENCY_CONTRACT` (acentelik sözleşmesi between the company and Waylo; PDF, valid_until
optional), required for sellability like the other org documents; admin approves as today. Partner panel lists it
with an explanation ("Waylo'nun sizin adınıza bilet satabilmesi için acentelik sözleşmesi").
2.3 Existing demo companies get both through their seed scripts (scripts/seed-*.py, idempotent).

## 3. Passenger data at booking

3.1 Per seat: first name, last name, gender (from the seat choice, locked), nationality; TC kimlik no required for
TR (11 digits with the official checksum), passport number + nationality required otherwise. Per booking: phone
and e-mail of the contact person (prefilled from the account). Optional "Engelli yolcu" flag per seat.
3.2 KVKK: one consent checkbox with a short text and a link to a bus passenger privacy notice page (who receives the
data: the bus company, for U-ETDS; retention as the carrier's legal duty). Booking fails without consent.
3.3 Identity numbers are stored as today (V5 columns), masked everywhere a customer or staff screen shows them
(`*******1234`), full only in the carrier's manifest (section 7).

## 4. Seat rules per company

The fixed platform gender rule becomes a company setting `allowMixedGenderNeighbours` (default false = today's
behaviour) in the partner bus settings, with the label "Yan yana farklı cinsiyet satışına izin ver". Seat-map
legend and error texts say it is the company's rule ("Firma kuralı: ..."). Same booking stays exempt.

## 5. Cancellation, refund and open ticket (md. 36/8)

5.1 Customer cancel at least 12 h before the boarding stop departure: full refund (D69, config from
USER-DECISIONS-0812 §1).
5.2 Later, until departure: no money refund; the seat is released and the customer gets an "Açık bilet" coupon worth
the amount paid for the cancelled tickets: personal (bound to the customer), BUS only, usable at every bus company on
Waylo, one coupon per purchase, valid 6 months from the cancellation, platform-funded (the cancelled company's escrow
is released back like a refund, the new company is paid normally when the coupon is used). Build it on the existing
promo-code / campaign model in pricing-service if it fits (single-use, customer-bound, fixed amount, vertical BUS,
expiry); otherwise a small dedicated table, same rules. The cancel dialog shows which case applies before confirming.
5.3 After departure: no cancellation.
5.4 Company cancels a trip that has tickets (today blocked with TRIP_HAS_TICKETS): allowed with a reason; every
ticket gets a full money refund automatically, passengers get an e-mail and an in-app notification
("{firma} {tarih} {saat} seferini iptal etti, ödemeniz iade edildi.").
5.5 Partial cancellation of one passenger inside a booking stays out of scope (whole booking, like Obilet).

## 6. Pre-contract information and the ticket

6.1 Checkout (web and mobile), before payment: carrier name and authorization number, agent identity line
("Satıcı: {acente unvanı}, MERSİS {..}"), total price including taxes, the cancellation summary (12 h full refund,
then 6-month open ticket until departure) and the note "Yolcu taşımacılığında 14 günlük cayma hakkı yoktur."
6.2 E-ticket (voucher page, PDF if one exists, confirmation e-mail): carrier name, address and authorization number;
agent name, title, address, F1 number, tax number; passenger name, masked identity, gender, seat; trip date and time,
boarding and alighting stops; price; PNR and a ticket number per seat; cancellation conditions; a red
"İPTAL EDİLDİ" band when cancelled.

## 7. Carrier manifest (for U-ETDS)

Partner bus panel, per trip: passenger list with seat, name, gender, nationality, full identity number, contact,
disability flag, booking time, status; CSV download. Row-level security as today (only the company's own trips).
Cancellations and open-ticket conversions show at once.

## 8. Sales switch

`BUS_SALES_ENABLED` stays the master switch (default false in compose). When this contract is done, dev and demo
turn it on through `.env`; production needs the real F1 document and contracts (user action).

## 9. Done when

Unit and service tests for: TCKN checksum, passport path, consent required, D2/B2 rejected, missing agency contract
closes sales, company gender setting both ways, 12 h refund vs open ticket boundary (Istanbul time), coupon rules
(personal, BUS only, one per purchase, expiry), trip cancellation refunds all tickets, manifest RLS. Web and mobile
unit tests for the passenger form, consent, checkout information and the ticket fields. Playwright bus spec updated.

## 10. Decisions and open points after the first build (08.12, architect)

10.1 Accepted: a late cancellation of a split-bill booking (several payers) refunds the money instead of issuing a
coupon, because a personal coupon needs one owner. This is more generous than md. 36/8 and costs nobody: in both cases
the carrier receives nothing for the released seat.
10.2 Before `BUS_SALES_ENABLED` goes on in production (all built 08.12 afternoon, verified in the D gate):
- A coupon worth as much as or more than the new ticket makes the payable amount 0. Such an order confirms without a
  card payment (payment `ZeroPayment`, a `ZERO-` provider reference, no PSP call; package-booking V22 allows a 0 TL
  item). The remainder of a bigger coupon is not refunded to the customer: it becomes platform income (one coupon per
  purchase, like Obilet). Loyalty points cannot take an order to 0: they pay at most half of what is left after the
  coupon (LOYALTY-CONTRACT 3.1), so points are refused on a ticket the coupon already covers.
- Ledger: using a coupon clears `OPEN_TICKET_LIABILITY` instead of `PLATFORM_DISCOUNT_COST` (payment V15), the unused
  rest goes to `OPEN_TICKET_INCOME`; a daily job moves expired coupons (6 months) to income, idempotent. Its manual
  trigger `POST /internal/open-tickets/expiry-run` exists only with `scripts/docker-compose.bus-test.yml`.
- The e-ticket shows the carrier address (done 08.12): the company enters it in its bus settings (`organization_settings.address`,
  bus V9, partner page "Firma adresi"); the organisation record in auth-service still has no address. Without an address the
  e-ticket line is left out.
- Mobile has the e-ticket screen (08.12, `mobile/src/app/bus-eticket/[id].tsx`).
