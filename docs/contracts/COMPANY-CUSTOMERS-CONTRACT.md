# COMPANY-CUSTOMERS-CONTRACT (D132, lane kurum-teklif, 01.01.2027)

Follows DECISIONS-3112-CONTRACT section 7. Findings of s5-kurumsal, o2-belediye and o1-okul-gezisi (01.01.2027), each checked
in the code first. Migrations: crm-service V13 (next free, no other lane uses crm), package-booking-service V46 (V47 stays free).
Taste questions were not asked: the smallest sensible solution is written here.

## 1. Group offer fit for a purchasing file

1.1 Sums. An offer line keeps its VAT included unit price and VAT rate and gets an optional accommodation tax rate (0 or the
rate of the day, default 0). Per line the rule of the orders (WithholdingBase, TAX-ADMIN 1.4): B = amount / (1 + VAT + accommodation
tax), each tax = B x rate HALF_UP to kuruş, base = amount - taxes. The offer shows base, one VAT sum per rate, the accommodation tax
sum and the total, they add up to the kuruş. Price per person = total / people of the request (adults, 65+, children), HALF_UP.
Computed by crm-service in the response (`sums`), the web and app only show them; the operations form previews with the same rule.

1.2 Content (all optional, plain text, the employee writes them): hotel name, stars (1 to 5 or empty = "Belirlenecek"), transport
company (empty = "Belirlenecek"), programme per day, included, not included, cancellation terms, change terms, payment ways
(HAVALE, KART, VADE, KAPORA, at least one when given), payment term, contact person at Waylo, contract and signing (who signs,
how it comes), other conditions. The operations form starts with ready sentences that only describe the process ("Sözleşmeyi
... imzalar", "İptal koşulları otel ve ulaşım firmasının koşullarına göre sözleşmede yazılır"), no legal promise, the employee
changes them. Validity date as before.

1.3 Seller. The seller block uses only LEGAL_COMPANY (legal-company.ts twins) values that are known; unknown values are left out,
never invented. Operations form: a warning when title or tax number is missing. The mail leaves the seller out (the
notification service does not hold these values) and says the seller stands on the offer page.

1.4 Versions and questions. Every offer gets a version number 1, 2, 3. A new version supersedes the open one, all versions stay
readable ("Önceki sürümler"). Accept and decline carry the offer id, accepted is always exactly that version (409 otherwise).
Customer actions "Soru sor" and "Değişiklik iste" (text, 2 to 2000 characters) write a message (crm `group_request_messages`,
kind QUESTION or CHANGE) linked to the shown version, operations answer (ANSWER) or send a new version. Operations can also ask
the customer ("Teyit istenen" points, kind OPS_QUESTION), the customer answers with the same box. Requests with an unanswered
customer message count as waiting work. Mails: operations answer and new version go to the customer.

1.5 Print and mail. The offer page prints on A4 (only the document, tables do not break inside a row, black on white). The
OFFERED mail holds the offer: version, lines (description, quantity, amount), base, VAT per rate, accommodation tax, total, per
person, validity, then the link.

1.6 Request form: optional institution title, tax office, tax number (10 or 11 digits with the checksum of the order invoice),
institution phone. They stand on the offer ("Teklif verilen"). Counts per age group instead of one age per child: 0-2, 3-6, 7-12,
13-17, adults, 65 and older, optional girls and boys (for the rooms) and accompanying teachers or leaders. Old requests with single
ages stay readable. The request page shows everything that was sent, no cut text. Request and offer say when the passenger list
can be filled: "Teklifi kabul ettikten sonra katılımcı listesini bu sayfadan yüklersiniz. Listeyi siz ve Waylo operasyon ekibi
görür."

## 2. Statement ("Döküm al") and cost code

2.1 `GET /api/orders/me/statement?from&to&by=PURCHASE|TRAVEL&format=json|csv` (package-booking-service, customer only, own orders
and the payer's paid shares of split orders, range at most 366 days, every order in the range, not the loaded page). Row: order
code, purchase date, kind, description, travellers, service dates, gross, VAT, service fee, refunded, remaining, invoice title,
cost code. A share row shows the payer's share as gross and remaining. Totals row. CSV: UTF-8 with BOM, semicolon, formula cells
escaped like the passenger export. Print page `/orders/dokum` (web) with totals on A4, app: CSV share and the same totals.

2.2 Cost code "Masraf ya da proje kodu": optional per order, at most 40 characters, the customer sets it before and after paying
(`PUT /api/orders/{id}/cost-code`, owner only), package-booking V46 `orders.cost_code`. On the booking document and the statement.

## 3. Smaller items

3.1 Invoice choice: the saved billing remembers the last kind, who paid "Kurumsal" last starts with Kurumsal, filled.
3.2 Flight search: at 9 passengers the same "Daha kalabalık mısınız? Grup teklifi isteyin." link as the hotel search.
3.3 Help: questions that answer "fatura", "döküm", "havale", "grup".
3.4 "Şirket bilgilerim" (web /profile/sirket, app /sirket): see, change, delete the saved company data and an optional accounting
address; "Muhasebeye gönder" mails a paid order's document there (stored address only, 5 per day, no free text, no special requests
or guest names). 3.5 One sentence on a paid order: "Faturayı hizmeti satan firma keser: <firma>. Waylo fatura düzenlemez."
3.6 "Bu yolculuğu tekrar al" (web): the flight search with the same route and passengers, date chosen again, no price copied.

## 4. School trips (o1)

Proposal only, no build: docs/proposals/okul-gezisi-veli-odemesi.md (parents paying by link, who paid, refund of one, consent form,
children's data).

## 5. Rooms, one person in or out, honest money line (D151, o1 third try, 01.01.2027)

No migration: the room is part of the encrypted row (payload "v2" with the room at the end, "v1" rows stay readable, room empty).

5.1 Room list. The CSV template gets the optional column "Oda" (a number or a short name, at most 12 letters, digits, space, dot or
dash; "01" is room "1"; empty = no room yet). Checked against the rooms of the request the accepted offer was made for (`rooms`,
no check when it is empty): a number room lies between 1 and that count, and the list holds at most that many different rooms. A
wrong room is a readable error on its line, like every other check. Masked views (`PassengerView.room`) and the operations CSV
(column "Oda") carry it. The request page shows "Odalar (n)": each room with its count and the shortened names, and who has no
room yet.

5.2 Print. `GET /api/me/group-requests/{id}/passengers/print?kind=ROOMS|PASSENGERS` (owner only) and the same under
`/api/admin/...` for operations (who may see the full list today) return full first and last names and the room only: no T.C. or
passport number, no birth date, no price. Web pages `/kurumsal/talepler/{id}/yazdir?tur=oda|yolcu` and
`/admin/group-requests/yazdir?id=..&tur=..`: one room per block, a line "Bu kâğıt kişisel veri içerir...". Every open of a full
list (print and CSV export) writes one log line with request, owner or operations, kind and the number of lines, never a name.

5.3 One person. `POST .../passengers/one` (same checks as a CSV row, added at the end), `DELETE .../passengers/{position}` (the lines
after move up), `PUT .../passengers/{position}/room` (empty clears). Only while the request is ACCEPTED, owner only (operations
replace the whole file as today). The whole file stays replaceable. Every row keeps "last travel day + 30 days" as erase date.

5.4 Money. When the list holds a different number of people than the offer was made for (`people`), the page says "Teklif 44 kişi
içindi, listenizde 43 kişi var. Tutar kendiliğinden değişmez, Waylo'ya yazın, yeni teklif gönderilir." and "Waylo'ya yazın" opens
the question box of 1.4 prefilled. No price is calculated.

5.5 Request number "#" and the first 8 characters of the id (like orders) on the request page and in "Grup taleplerim"; the request
summary wraps long words instead of cutting.

## 6. Offer from the catalogue and dated terms (D152, w1-operasyon-5, 01.01.2027)

6.1 "Waylo'daki otelden seç" (operations form): city and optional name over the public hotel search (`GET /api/hotels/search`,
published hotels only), dated with the request's stay, rooms and people. Choosing fills hotel name and stars and keeps the
hotel id with the offer (crm V19 `group_offers.hotel_id`, no foreign key, only kept with a hotel name). Typing the name by hand
clears the id. The form shows today's cheapest public price of that stay as a hint ("Sitedeki fiyat: ..., grup fiyatını otelle
konuşun"), it is never copied into a line. Offer page and print: a chosen hotel gets "Oteli görün" (`/hotels/{id}`), a typed one
no link.

6.2 Dated terms: a sentence with "N gün öncesine kadar" counts back from the request's start day, a written dd.mm.yyyy counts as
itself (`termDay`, web and app twins). The form warns next to the field when free cancellation is already over or ends before
the offer's validity day, and when the deposit day (payment terms) is over or after the free cancellation day. With a warning
the offer goes only after "Tarih uyarılarını gördüm" is ticked; any change of the texts or the validity unticks it. The
customer reads the day beside the sentence ("16.01.2027 gün sonuna kadar"). No server rule: the texts stay the employee's.

6.3 Steps after acceptance (crm V20): Kabul edildi (day of the accepted offer), Sözleşme ve ödeme bilgisi gönderildi, Kapora
alındı, Kesinleşti (operations tick and untick them, `PUT /api/admin/group-requests/{id}/steps/{step}` with `{done}`, the day of
the tick is kept), Yolcu listesi tamam (follows the real list: as many passengers as people of the request, no day). Shown on the
offer for both sides once accepted (`steps` in the response, empty before). No money moves, "Kapora alındı" only records what
operations saw. A first tick sends the customer the usual group request mail (kind STEP with the step); unticking sends nothing.
The app shows the steps in a later round.

6.4 Support (D134 follow-up): while Waylo waits for the company (`companyAskedAt`), asking the company and writing to the customer
keep the case OPEN, the operations list shows "Firmanın yanıtı bekleniyor". The company's answer makes it OPEN with a fresh
`updatedAt`; the operations list is ordered by `updatedAt` (last moved first), so the answered case is on top again.
