# DECISIONS-3112-CONTRACT: the user's nine answers of 31.12.2026 (D123)

Status: binding. Owner: architect. Each section is one lane. A section names the rule, the owner service, the reserved
Flyway number and the smallest set of screens. Where the code says something else, take the smallest safe reading and report it.
UI texts: formal "siz", correct Turkish letters, no invented data, no internal words. Money rule in every test: collected =
refunded + held + released, to the kuruş.

Reserved migrations (final numbers are set at integration, never reuse another lane's number):
car-rental V13 (1), V14 (2). bus V11 (3.1), V12 (3.2). hotel V22 and V23 (4), V24 (5). package-booking V32 (1), V33 (2), V34 (6),
V35 (7), V36 to V39 (8). payment V24 (8), V25 (10). crm V12 (7). auth V16 (8), V17 (9). notification V4 (9).

## 1. Car: the money opens when the company confirms the return (answer 1c)
1.1 The QR scan at pickup (`VoucherRedemptionService`) of a CAR item marks the voucher REDEEMED and the rental picked up, the
escrow item stays HELD and no loyalty event is sent. All other verticals keep today's release at the scan. The scan answer says
so: "Araç teslim edildi. Ödemeniz araç dönünce açılır.".
1.2 A picked up rental can no longer be cancelled by anybody through a cancel path (customer item cancel, order cancel, split
cancel): 422 `RENTAL_PICKED_UP` "Araç teslim alındı, kiralama iptal edilemez.". The cancellation preview answers 200
`{cancellable: false, blockedReason: "RENTAL_PICKED_UP"}` like its other blocked cases (ALREADY_CANCELLED). Until now the released escrow stopped
this, so every cancel path needs the new check with a test. Waylo's own staff refund stays possible as today.
1.3 car-rental-service owns the return (V13): one record per rental with actual return time, odometer at pickup and return, fuel
at pickup and return (eighths, 0 to 8), condition NO_DAMAGE or DAMAGE, note, up to 8 photos (stored and checked like car
documents), and a list of extra charges {LATE, KM, FUEL, DAMAGE, CLEANING, OTHER, amount, note}. Pickup values are optional and
can be entered at the scan. Return time and condition are required, DAMAGE needs a note and at least one photo. The record can
be corrected by the company for 24 hours, every version is kept.
1.4 Saving the return writes an outbox event in the same transaction, package-booking consumes it idempotently, releases the
escrow item once and publishes the loyalty event that the scan sent before. A failing payment service is retried until it works,
the rental shows "Para açılıyor" meanwhile. Extra charges and damage never change the released amount.
1.5 Extra charges are information: the deposit is held by the company at the desk, Waylo collects nothing. Text for both sides:
"Bu tutarları Waylo tahsil etmez, depozitonuzdan firma düşer.". The customer sees the whole record with the photos on the order
(web and app), gets a mail and a notification, and can press "İtiraz et": a support case of the order with the topic "Araç
iadesi ve hasar", visible to the company and to operations. The objection does not stop the money, it is a record.
1.6 No automatic release. A rental whose return time passed 3 hours ago without a record is "Dönüş onayı bekliyor": banner and
one mail a day (at most 5) to the company, and a waiting work counter "Dönüşü onaylanmayan kiralamalar" for operations, who can
record the return for the company with a reason.
1.7 Partner screens: `/partner/car/rentals` gets the tabs "Teslim edilecek", "Kirada", "Dönüş onayı bekliyor", "Tamamlanan",
and a phone friendly screen "Dönüşü kaydet" (camera input, fuel steps, km with the allowed km and the extra km fee computed from
the rental, summary before saving). Earnings show such items as "Araç dönünce açılır".
1.8 Rows released before this change stay released. No-show and non-refundable cancel settle as today.
1.9 Update CAR-RENTAL, CANCELLATION and PAYOUT contracts, API-DOCS, `scripts/test-car-order.py`, `test-car-rental.py`,
`test-payouts.py` where they expect the release at the scan.

## 2. Car: order while the licence is under review (2b), foreign licences (8a)
2.1 The hold gate accepts a licence with status PENDING when the pickup is more than 24 hours away. All other checks (expiry,
class, licence years, age) run on the uploaded data. No licence or a rejected one: as today. Pickup within 24 hours without an
approval: `DRIVER_LICENCE_PENDING` with "Araç alışına 24 saatten az kaldı. Ehliyetiniz onaylanmadan bu araç ayrılamaz.".
2.2 The rental (V14) remembers that the licence is pending and the deadline (pickup minus 24 hours). An approval runs the checks
again with the approved data and fills the licence fields. A rejection mails the customer the reason and the deadline: "...
tarihine kadar yeniden yükleyin, yoksa araç ücretsiz iptal edilir.".
2.3 At the deadline a job cancels the car item free of charge when there is still no approval: outbox event, package-booking
cancels only that item with a full refund to every payer (also when the normal terms would give less, promo and points as in a
cancellation by Waylo), releases the vehicle, mails customer and company with the reason. Idempotent, safe against an approval
at the same moment (exactly one wins). The pickup scan refuses a rental without an approved licence.
2.4 Screens: car list, planner car step, cart and order (web and app) say before the purchase "Ehliyetiniz inceleniyor.
Siparişi şimdi verebilirsiniz. ... tarihine kadar onaylanmazsa araç ücretsiz iptal edilir ve tutar iade edilir.". Without any
licence the upload comes first, then the same search continues. Order and partner rental show "Ehliyet onayı bekleniyor". The
operations queue is sorted by the nearest deadline and shows the time left.
2.5 The licence has a country (default TR). For another country: class B, BE or "Diğer", where the reviewer must choose B or BE
when approving, no rule "18th birthday before issue", still at least 18 years at upload, an optional third file for a
translation or an international driving permit. The form names the country, the admin list shows and filters it, approval is by
hand. What a foreign visitor needs in Türkiye: check an official source, write only what it says, with the link in the contract.
2.6 KVKK note of the form names the new data. Old rows are TR.

## 3. Bus: birth date and guardian (6b), seats sold by the company (4a, bus part)
3.1 Every passenger of a new bus hold gives a birth date (V11). Under 18 on the departure day (Europe/Istanbul) also a guardian
name and phone, 422 `GUARDIAN_REQUIRED` with the passenger number, `INVALID_BIRTH_DATE` for impossible dates. When an adult
travels in the same purchase he can be chosen as the guardian, only the phone is asked. Web, app, saved travellers (fill the
date), e-ticket and booking document ("Veli: ..."), the company's manifest (age and guardian), the KVKK text of bus passengers
on both surfaces. Old tickets without a date keep working. The preselected gender "Erkek" goes away: nobody is preselected.
3.2 The company marks seats it sold itself (V12, table of seat blocks with trip, seat, segment, optional gender for the
neighbour rule, optional name and note, who and when, released at). It uses the same lock as a customer hold: of two parallel
attempts on one seat exactly one wins, tested on a real PostgreSQL. Customers see such a seat as taken, counts and offers follow.
3.3 Partner screen "Koltuk planı" per trip (phone friendly): the seat map with free, sold by Waylo, held, sold by you. Choose
free seats, gender and note, "Satıldı olarak işaretle", and take it back. Waylo tickets cannot be touched there. The manifest
lists these seats as "Firma satışı". A schedule that creates trips never copies blocks.

## 4. Hotel: rooms sold by the hotel (4a, room part) and hotel chains (4e)
4.1 Own sales (V22): record with room type, check-in, check-out, number of rooms, optional guest name and note, who and when,
cancelled at. A night's availability = allotment - out of service - held - confirmed - own sold. Creating one is atomic over all
nights and refused with the first missing day, never below what Waylo already sold. Calendar and day cell show "Sizin satışınız:
2", quick form "Kendi satışımı ekle", list with take back. The inventory automation must not erase it.
4.2 Bulk prices for chains: page "Toplu fiyat": several hotels of the organization, room types, rate plans, date range,
weekdays, action (set, percent up or down, amount up or down, rounding to 1, 5, 10 or 50), preview with the number of nights,
lowest and highest old and new price and warnings, then apply. Every operation is stored with the old values and can be undone
as a whole while no newer change touched the same nights. Permission per hotel, one audit entry.
4.3 Reports: page "Raporlar" per hotel and for the chain: month, sold room nights (Waylo and own), available nights, occupancy,
revenue by stay date, average price per sold night, revenue per available night, cancellations, how many days before arrival
people book. From stored rows only, CSV with a Turkish Excel friendly format. A formula next to every number.
4.4 Channel connection (V23): API keys per organization (shown once, stored hashed, name, permissions, last use, revoke) and
`/api/channel/v1`: hotels and room types, read and write availability and prices by date range, read Waylo reservations since a
time with a cursor. Rate limited in the gateway, errors in English with codes, docs/CHANNEL-API.md, partner page "Kanal
bağlantısı". No name of a real channel manager anywhere, no claim that one is connected.

## 5. Hotel amenities and accessibility (4f)
5.1 A fixed catalogue in hotel-service (V24) with codes, Turkish and English names and groups: Genel, Havuz ve sağlık (with
"Kaplıca (termal)"), Aile, Oda, Yiyecek, İş, Erişilebilirlik (basamaksız giriş, rampa, asansör, engelli odası, tutunma barlı
banyo, engelli otoparkı, kabartma yazı, işitme döngüsü, rehber köpek kabul edilir, ışıklı uyarı). Hotel level and room type
level. Three numbers for access: accessible rooms, narrowest door in cm, steps at the entrance.
5.2 Partner page "Olanaklar" (checklists by group). Publishing does not require it.
5.3 Hotel page (web and app): "Olanaklar" and a separate block "Erişilebilirlik". Without data it says "Bu otel erişilebilirlik
bilgisi girmedi." with a link to the support topic for accessibility. Never guess.
5.4 Filter `amenities` (all of them) in search and discover, filter sheets on `/hotels`, the planner results and the app, kept in
the address. A room level amenity in a dated search counts only for offers of such a room.
5.5 The demo seed gives the demo hotels of our own seed companies fitting amenities, no other hotel is touched.

## 6. Legal texts as drafts (answer 5)
6.1 Web pages and app screens with the same content from one source each: Gizlilik ve KVKK aydınlatma, Kullanım koşulları, Ön
bilgilendirme formu, Mesafeli satış sözleşmesi, İptal ve iade, Çerezler, Hakkımızda, İletişim. Every page starts with "Taslak
metin. Avukat onayından geçmedi.". Company details come from one file with empty values, an empty value is shown as "[Şirket
unvanı eklenecek]" and so on, a test makes sure no invented value is there. Research the rules in force (6502, Mesafeli
Sözleşmeler Yönetmeliği, 6563, 6698 with the 2024 changes, Paket Tur Yönetmeliği, 1618), official sources, links in the contract.
6.2 Links in the footer, at registration (information, no preticked box), on the licence form, on flight, hotel and car guest
forms and in the app under Hesap. The text of the bus passenger box says what is a legal duty and what is consent.
6.3 Before paying (web and app, single and split, each payer for his own part): an unticked box "Ön bilgilendirme formunu ve
mesafeli satış sözleşmesini okudum, onaylıyorum." and the order's own documents: seller and Waylo's role per item, items, prices
with taxes and fees, cancellation terms, why there is no 14 day right of withdrawal for dated travel services, complaint ways
(hakem heyeti, tüketici mahkemesi). Page `/orders/{id}/sozlesme`, printable, link in the confirmation mail.
6.4 The acceptance is stored (V34: order, user, document version, time, web or app). The server refuses a payment without it only
when `waylo.legal.require-acceptance` is true. Default false while the texts are drafts, the clients always ask.
6.5 A seller box per item in cart and order: who provides the service, who sells, licence number when we have it, "eklenecek"
when we do not.

## 7. Groups and companies (4c)
7.1 Company invoice: "Fatura: Bireysel / Kurumsal" in the cart and direct purchase (web and app) with title, tax office, tax
number (checksum), address and e-mail, saved for the next time. Stored on the order (V35), shown on order, booking document,
company's order view and mail. Waylo does not issue an invoice: the text says who will.
7.2 Page `/kurumsal` (web, linked in the footer, and an app screen under Hesap) and the group request: organization kind and name,
what is needed (hotel, bus, flight, car, tour), from, to, dates and flexibility, adults, children with ages, wheelchair users and
other needs, rooms, budget, note, contact. crm-service V12. The limits of the search forms (9 flight passengers, 5 bus seats, 10
rooms) link there: "Daha kalabalık mısınız? Grup teklifi isteyin.".
7.3 Operations page "Grup talepleri" with a waiting work counter: state NEW, IN_REVIEW, OFFERED, ACCEPTED, DECLINED, EXPIRED,
CLOSED, internal note, offer with lines (description, quantity, unit price with VAT), total, valid until, conditions. The customer
gets a mail, sees a printable offer and accepts or declines. Payment of an accepted offer is arranged by operations, the page says
so, nothing is charged.
7.4 Passenger list for an accepted request: CSV template, upload or paste (comma, semicolon or tab, UTF-8 or Windows-1254), a
check per row (name, birth date, gender, T.C. number checksum or passport), errors by row before saving, stored encrypted, masked
on screens, export only for operations, deleted 30 days after the last travel day. The same reader fills "Yolcularım" up to its
limit.

## 8. Travel agencies and tours (4d)
8.1 Business type TRAVEL_AGENCY "Seyahat acentesi" (auth V16): application, documents (TÜRSAB belgesi, vergi levhası), review,
partner menu, payout profile like the others.
8.2 Tours live in package-booking-service as their own package `tour` (V36 to V39), no new service. Tour: title, summary,
description, departure city, places, days and nights, plan day by day, included and not included, meeting place, languages, age
limits, accessibility note, cover photos (checked like hotel photos), cancellation terms (free until N days, else none), price
per adult and child, single room supplement. Departures: date, time, capacity, own price, minimum number of people, state OPEN,
GUARANTEED, CLOSED, CANCELLED. Partner edits a draft, sends it, an admin publishes or returns it with a reason.
8.3 Vertical TOUR through the whole chain: search and detail pages (`/turlar`, app), departure and party, passengers with
identity and birth date (guardian rule of 3.1 under 18), cart, hold with expiry, order (single, package, split), taxes, payment
and escrow (V24, commission rate per vertical, no sale without a rate), voucher and scan by the agency on the departure day,
release, no-show, cancellation, refund, partner orders, earnings, mails, booking document, admin lists, notifications. Every
`switch` over the vertical gets a TOUR case, a test finds a missing one.
8.4 An agency that cancels a departure (or does not reach the minimum) refunds every customer in full. The page shows the
agency's name and TÜRSAB number. Contract text for package tours comes from section 6.
8.4a Decision day of the minimum (D124). Rule in force: Paket Tur Sözleşmeleri Yönetmeliği (RG 14.01.2015, 29236, amended RG
15.05.2020, 31128) m.5/1-f (the minimum and the last day to announce a cancellation are told before the contract) and m.14/1-d
(an agency that cancels for too few participants is free of further liability only when the cancellation reaches the customer in
writing or on a durable medium at least 20 days before the start). So `decisionDate` = start date minus 20 days
(TourRules.MIN_DECISION_DAYS), null without a minimum. A minimum can be set only while that day is still ahead (422 minPeople).
The field is in the partner, admin and public departure answers, with `decisionPending` (the day has passed, still OPEN, not
decided). The agency gets a mail 3 days before and on the day (partner-events, subjectType TOUR_DEPARTURE, MIN_REMINDER and
MIN_DAY, each once). On the partner tour page: "Yine de yap" (POST .../departures/{id}/go, state GUARANTEED, who and when kept)
and "İptal et" (the cancel endpoint, full refund of every customer). Nothing is cancelled automatically. After the day an OPEN
departure below the minimum takes no new bookings (list, detail and the hold UPDATE) until the agency decides. Operations sees
the due and overdue departures in GET /api/admin/tours/departures/min-decisions.
8.5 Not in this lane: booking Waylo's stock for the agency's own customers at net prices.

## 9. English and foreign currency (4b)
9.1 Phase 1 (now, new files plus the smallest hooks): language TR or EN on web and app. `t('Türkçe metin', values)` looks the
Turkish source text up in `locales/en.json`, missing entries fall back to Turkish. Choice in header, footer and settings, kept in
a cookie (web) and storage (app), first visit follows the browser or phone. `<html lang>`, dates and numbers follow it. A check
script lists texts without translation and customer texts that are not wrapped yet.
9.2 Currency display TRY, EUR, USD, GBP from the central bank rates the seat service already stores: public read endpoint with
date, prices show the lira amount first and "yaklaşık € 65" next to it, the payment is always in lira and every pay screen says so.
9.3 Phase 2 (after all other lanes are merged): wrap and translate every customer screen, web and app. Mails in the user's
language (auth V17 stores it, notification V4 if needed). Partner and admin screens stay Turkish.
9.4 Legal drafts stay Turkish, the English page says that the Turkish text is binding.

## 10. Mails like the site (9a), commission on the public page (3a)
10.1 All mails (templates and texts built in code, customer, company and operations) use the colours, logo word and font stack of
the site (primary #0f766e, text #1b1f24, surface #f4f5f7, Fira Sans with a system fallback), 600 px, readable without pictures
and in dark mode, one shared layout. Text content does not change. The sender stays as it is (answer 7).
10.2 `/isletme` explains the money: commission rate per business type read live from a public endpoint (nothing shown when no rate
is set), an example with those rates, when the money opens (hotel at check-in scan, bus at boarding, car when the company confirms
the return, tour at the departure scan), how it is paid ("Talep ettiğinizde banka hesabınıza"). "N iş günü" is an admin setting
(payment V25) that is empty until the user gives the number, an empty value shows no promise.
