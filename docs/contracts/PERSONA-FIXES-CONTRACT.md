# Persona fixes contract (31.12.2026, user 05:45: fix what the persona sweep found)

Source: the 19 persona reports and the two verification files of 31.12.2026 (notes/feedback/2026-12-31, local). Only
verified bugs and clear gaps are here. Product direction (agency accounts, group and corporate sales, languages, when
car money is released, private car listings, channel connections) is decided by the user and is NOT part of this file.
Texts are formal Turkish ("siz") with correct letters. No invented data on screens.

## 1. Money shown to partners (payment-service, partner earnings page)

1.1 `EscrowItem.getWayloPayableAmount()` is 0 for a REFUNDED item and for an item settled as `CANCEL_OPEN_TICKET`
(neither is ever paid out, PAYOUT-CONTRACT 2). Balances and payouts do not change, they never used this getter.
1.2 A REFUNDED row on `/partner/earnings` shows "Komisyon: alınmadı", "Net: 0,00" and the line "Müşteriye iade edildi,
size borç ya da alacak oluşmadı.". No "Waylo tarafından ödenecek" and no stopaj line. The API keeps the values of the
sale (`gross`, `commission`, `partnerNet`), only the page changes; the card "İade edilen" becomes "İade edilen (net
payınız)".
1.3 The commission rate is visible. Each earnings row gets `commissionRate` (the escrow snapshot), the page shows it
next to the amount ("120,00 TL (%8)"). New `GET /api/partner/organizations/{organizationId}/commission-rates` (same
access check as the earnings, gateway route next to it) returns the rates in effect now for that organization:
`[{ vertical, rate, organizationSpecific, validFrom }]` through `CommissionService.resolveRate`. The page asks for the
verticals of the open organization and shows above the balance: "Waylo komisyonu: satış tutarının %10'u. Oran değişirse
yalnız yeni satışlara uygulanır." (the rate is a snapshot at capture, PAYOUT-CONTRACT 2). Without a rate: nothing.
1.4 One explanation of how the money arrives, instead of the two sentences that contradict each other (the page's
"banka havalesiyle manuel" and `PROFILE_NOTE`):
"Payınız iki yoldan gelir. iyzico, hizmet tamamlanınca payınızı doğrudan banka hesabınıza aktarır. iyzico'nun
aktarmadığı tutar çekilebilir bakiyenizde birikir: talep ettiğinizde Waylo onaylar ve banka havalesiyle gönderir."
`PROFILE_NOTE` keeps only "Bilgiler vergi levhanızla aynı olmalıdır." (IYZICO-CONTRACT 2.3 text follows). A private
person (`legalForm` PERSONAL) sees "Bilgiler kimliğinizle aynı olmalıdır." instead.

## 2. Accommodation tax in 2027 (pricing-service seed and texts)

The 1 % rate was extended to 31.12.2027 (12059 sayılı Cumhurbaşkanı Kararı, RG 28.11.2026). The local database row was
moved on 31.12.2026 through the admin API. The seed and TAX-ADMIN-CONTRACT 1.3, 2 and 3 follow:
- `scripts/seed-tax-rates.py`: HOTEL KONAKLAMA_VERGISI 0.02 starts 2028-01-01 with the note "%1 indirimi 31.12.2027'ye
  uzatıldı (12059 sayılı CK, RG 28.11.2026). Yeniden uzatılırsa düzeltin". When a not yet started 0.02 row exists on
  another date, the seed moves it with PATCH instead of adding a second one.
- Examples in the contract and in tests that only illustrate the rule may keep their dates.

## 3. Dates, keyboard and screen reader (web customer pages and shared components)

3.1 `components/calendar/DateField` gets `kind`: `travel` (min today, max today + 1 year unless given), `birth` (max
today or the given max, 110 years back), `past` (up to today, 70 years back), `expiry` (from today, 20 years ahead),
`filter` (panel lists: 3 years back, 2 years ahead). The year list shows only years that can be chosen, plus the year
of the current value. Every use gets the right kind: no customer date field offers a day before today, the licence
form uses birth (18 years or older), past and expiry, document uploads use expiry.
3.2 Keyboard: arrows, PageUp and PageDown that reach a month that is not drawn move the focus to that day (as
`DateRangePicker` already does). While the calendar is open Tab stays inside it. Escape and choosing a day close it and
return the focus to the field. The field's accessible name says the value: "Giriş: 20 Ocak 2027" or "Giriş: seçilmedi".
3.3 The first Tab stop of every page is "İçeriğe geç" (visible on focus, jumps to `<main>`), customer and panel shells.
3.4 A button or link that repeats on a list names its item and starts with its visible text: "Seç: Standart oda, Oda
kahvaltı, ₺2.900", "Seç: PC1886, 08:10 - 09:25, ₺1.705", "Favorilere ekle: {otel}". A card link's name is the hotel
name, place, stars and price, never the photo credit (the credit stays visible).
3.5 Form errors: a failed submit puts the message in a `role="alert"` element, marks the field with `aria-invalid` and
`aria-describedby`, and moves the focus to the first wrong field. Forms: flight passengers, bus passengers, car, cart,
register, login, code entry, profile, licence, saved travellers. The code page focuses its first box when it opens.
3.6 The QR image has the text "Karekod: {kod}" and below it: "Görevliye bu karekodu gösterin ya da kodu okuyun.".
3.7 Consent boxes and legal notes in the purchase steps are at least 14 px.
3.8 Letters: "Zaten hesabınız var mı?", "Kapalı günler satılmaz", "Yarım pansiyon", "Her şey dahil".

## 4. Partner panel forms (partner pages, auth-service member list)

4.1 Car branch form: hours come as `HH:mm:ss` and are shown and kept as `HH:mm`, so "Güncelle" is enabled as soon as
any field of a valid form changes.
4.2 Bus schedule form: filling the arrival copies the time AND its "+1 gün" mark to an empty departure. The last stop
has no departure field (the payload repeats the arrival). A time before the previous one is refused next to its field:
"Bu saat bir önceki saatten erken. Gece yarısını geçtiyse \"+1 gün\" kutusunu işaretleyin.". `busErrorMessage` and the
other panel error helpers never show a server field name: `stops[2].departureOffsetMinutes: ...` becomes "3. durak:
saatleri kontrol edin.", `plateNumber: ...` becomes "Plaka: ...".
4.3 Trip lists of the panel mark a stop on the next day with "+1" like the customer pages, are grouped by day and have a
date range filter (opens on the next 14 days). The bus orders table says "Varış", not "Check-out".
4.4 No raw code reaches a person: document types, statuses, categories and gearboxes go through one label map per area
(known: `VEHICLE_REGISTRATION`, `RENTAL_INSURANCE`, `TRAFFIC_INSURANCE`, `APPROVED`, `ECONOMY / MANUAL`). An unknown
code shows "Bilinmiyor", never the code.
4.5 The banner "Eksik işletme belgeleri" lists only documents that are missing, rejected or expired. Uploaded ones are a
second, neutral line: "İncelemede: Vergi levhası, Yetki belgesi". Same rule for hotel, car and bus. Car and bus answer
with a state per document (`MISSING`, `PENDING`, `REJECTED`, `EXPIRED`) as the hotel already does, selling still needs
APPROVED.
4.6 Team: `GET members` returns to a hotel-scoped role (HOTEL_OWNER, HOTEL_MANAGER) only the grants of his own hotels,
an organization owner sees all. The page shows for each grant which hotel it is for, hides "Rol ver" and "Yetkiyi
kaldır" from people who may not use them, and the hotel switcher lists only hotels the user has a role for. Menu entries
of areas without permission are not shown.
4.7 Hotel calendar: the row says the state ("Satışta", "Kapalı") and the button the action ("Kapat", "Aç"). New "Tarih
aralığını kapat / aç": from, to (at most 366 days), all room types or a choice, preview "3 oda tipi, 90 gün kapatılacak.
Mevcut rezervasyonlar etkilenmez.", saved in one request per room type through the existing inventory write (source
MANUAL, so the automatic rule does not reopen the days).
4.8 Room type form: a save that fails moves the focus to the wrong field and says which number is wrong ("Yetişkin
sayısı en az ... olmalı"). Document upload: "Geçerlilik bitişi (zorunlu)" when the date is required, the help text
follows the chosen document type, the vehicle list shows the plate.
4.9 Stopping a vehicle asks first: "Araç yeni aramalarda görünmez. Mevcut kiralamalar etkilenmez.". Cancelling a trip
without passengers uses the same dialog as one with passengers.

## 5. Waylo operations (admin pages, auth, hotel, car, bus services)

5.1 The admin home starts with "Bekleyen işler": applications, hotel, car and bus documents, hotel publications, driver
licences, packages, payout requests, bank accounts and support cases, each with its count and the age of the oldest
one, each a link to its queue. The same counts are badges in the menu. They refresh every 60 seconds while the page is
visible. A count that fails to load says "yüklenemedi", never 0.
5.2 An application can be returned: "Geri çevir" with a reason (3..500 chars). `POST
/api/admin/organizations/{id}/return {reason}` only for PENDING with `submitted_at`: clears `submitted_at`, stores
`status_reason`, `status_changed_by`, `status_changed_at` (new auth-service migration). The applicant sees "Başvurunuz
geri çevrildi: {neden}. Düzeltip yeniden gönderebilirsiniz." and can submit again. `suspend` stores its reason in the
same columns and the partner sees it. Drafts that were never submitted are not listed among waiting applications.
5.3 Tax numbers: a TAX_CERTIFICATE document number must be a valid VKN (10 digits, checksum) or T.C. kimlik number (11
digits, checksum), 400 with "Geçerli bir vergi ya da T.C. kimlik numarası girin.". The admin sees next to a document
"Bu numara {n} işletmede daha var: {adlar}" (a warning, not a block: a chain may use one number). The three services
answer `GET /api/admin/{hotel|car|bus}-documents/number-usage?number=` for this.
5.4 Rejecting a car document asks for the reason before it is sent, exactly like hotel and bus documents.
5.5 "Belgeyi aç" shows the PDF or image inside the page (dialog, works without a new tab), licence photos open large.
5.6 Orders and support cases show the customer's name and e-mail and the company names, not ids. Orders can be searched
by customer name or e-mail, vehicles by plate, brand or company, support cases by customer.
5.7 A decision shows who made it and when. An approved document or licence can still be rejected with a reason ("Onayı
geri al"), the consequences are those of a rejected document today (sales of what needed it stop, existing bookings
stay).
5.8 The companies table shows the owner's e-mail and the tax number of the newest tax certificate. The commission field
in the approval dialog is read-only until "Oranı değiştir" is pressed.

## 6. Messages to partners and licence holders (auth, hotel, car, bus, payment, notification services)

6.1 Every decision about a partner reaches the owners by e-mail: application approved, returned, suspended; hotel, car
and bus document approved or rejected; hotel publication approved or rejected; payout profile and bank account approved
or rejected. A licence decision reaches the customer in the app list and by e-mail.
6.2 Transport: the transactional outbox that auth, payment and package-booking already use (same table, relay, metric),
added to hotel, car-rental and bus. One event type `PARTNER_DECISION` {eventId, organizationId, subjectType, subjectName,
decision APPROVED|REJECTED|RETURNED|SUSPENDED, reason, link} on the topic `partner-events`, and `LICENCE_DECIDED`
{userId, decision, reason} on the same topic. Written in the transaction of the decision.
6.3 notification-service: `PartnerEventListener` rules apply (own group, processed once, not older than 24 h, fails
soft). Subjects: "Başvurunuz onaylandı", "Başvurunuz geri çevrildi", "Belgeniz onaylandı: {belge}", "Belgeniz
reddedildi: {belge}", "Oteliniz yayında: {otel}", "Yayın isteğiniz geri çevrildi: {otel}", "Ehliyetiniz onaylandı",
"Ehliyetiniz onaylanmadı". The body has the reason and one link. Several approvals of one organization within 10
minutes may be separate mails.
6.4 Order mails: the confirmation mail of a customer lists the passenger or guest names, the PNR or booking code of each
item, the cancellation condition and the seller or provider, as shown on the order page. The `ORDER_PAID` items get
the missing fields (passenger names without identity numbers, seat, `pnr` for every vertical, `cancelRuleText`).
6.5 The reason a bus company writes when it cancels a trip is sent to the passengers: "Firmanın açıklaması: ...". The
form says so before sending: "Bu açıklama yolculara gönderilir.".

## 7. Flights can be bought (package-booking, flight-seat-inventory, web and app flight and cart screens)

7.1 Since 3155dc2 every order with a DUFFEL flight fails with 409 `HOLD_NOT_EXTENDABLE`: the checkout extends every hold
to now + 15 minutes, a DUFFEL hold follows the airline's deadline and refuses. Rule: a DUFFEL hold is never extended,
the order keeps its own `expiresAt` and `order.hold_expires_at` stays the earliest hold. With less than 3 minutes left the
checkout answers 409 `CART_ITEM_EXPIRED` as today. A split of such an order is still refused (SPLIT-BILL-CONTRACT 2), the
button says why: "Bu uçuşun fiyatını havayolu 24 saat tutmadığı için hesap bölüştürülemez.".
7.2 The web cart blocks "Sepeti satın al" for every DUFFEL item: it asks for T.C. numbers the item never has. One helper
decides for both the button and the fields: INTERNAL flights and buses need an identity per passenger, a DUFFEL item
needs a passport number only when its offer asks for one. Whatever is missing has its field in the cart, a disabled button
always has a reason with a way out. Same rule in the app.
7.3 An order that cannot be created says why in Turkish next to the button (sold out, price changed, time over, licence
missing), never only "Sipariş oluşturulamadı.". The message names the item.
7.4 Exit rows (`exitRow` true) are only for passengers of 18 and older who do not carry a lap infant. For the others the
seat is not selectable: "Acil çıkış sırası 18 yaşından küçükler ve kucağında bebek olan yolcular için seçilemez.". The seat
service checks it too when it knows the row (422 `SEAT_EXIT_ROW`). The DUFFEL map is computed today for the first
passenger only: each seat must say for which passengers it is sold (`available_services[].passenger_id`) and at which
price, the clients disable it for the others. "Acil çıkış sırası" is part of the seat's spoken name.
7.5 Passenger cards carry the age of the search: "3. yolcu · Çocuk (9 yaş)". A birth date that does not fit says which
passenger and which age: "3. yolcu: doğum tarihi aramada yazdığınız yaşla (9) uyuşmuyor.".
7.6 More than 9 passengers: the field stops at 9 and says "Tek seferde en fazla 9 yolcu için bilet alınabilir.". No value is
lowered silently.
7.7 The service fee is part of every flight price from the first list on: "2 yolcu: ₺3.398,00 (hizmet bedeli dahil)". The
price per person stays visible. Same number in list, offer, cart and order.
7.8 Flight result cards fit a 360 px wide screen, every button is inside the card.
7.9 Round trip: each leg stays its own cart item (FLIGHT-SUPPLIER-CONTRACT), but nobody buys one way by mistake. While
the other leg is missing the offer page says "Bu yalnız gidiş uçuşu. Dönüş: 20.02.2027", the main button is "Sepete ekle
ve dönüşü seç" and leads to the return list, the second one "Yalnız gidişi al". The cart shows "Dönüş uçuşu seçilmedi"
with a link while a round trip has one leg.

## 8. The app keeps the family (mobile)

8.1 Signing in must not throw away what a guest planned. `CartScope` and `FavouritesScope` are keyed by the user and wrap
the whole tree, so a login rebuilds the plan, the trip context and the home form. Only their own state may be reset, the
children stay mounted. Guest to user: plan, trip context and home form stay. User to guest and user A to user B: everything
personal is cleared (as today on logout).
8.2 The return address after login carries the whole party (`childrenAges` as well), and the hotel screen of the planner
reads the children from it when the plan is empty.
8.3 Every heading and summary shows the whole party with `planPartyText` ("2 yetişkin, 1 çocuk, 1 bebek"), web trip page
included.
8.4 When a session ends by itself the app says so: "Oturumunuz kapandı. Sepetiniz giriş yapınca geri gelir.".
8.5 Licence form (app and web): no date is filled in for the person. Birth, issue and expiry date start empty ("Seçin"),
the first tap opens the picker and a value exists only after the person confirmed it (today `OptionalDate` in the app
writes 7 January 1997 and today's date on the first tap). Sending is possible only when all three were chosen, the
rules are checked before the upload.
8.6 The planner's transport step: choosing a return trip never leads back to the hotel page.
8.7 Split bill: a time over one hour reads "23 sa 58 dk". The panel says what happens: "24 saat içinde herkes ödemezse
sipariş iptal olur, ödenen paylar tam iade edilir.". "Siparişi iptal et" is shown only to the owner (SPLIT-BILL-CONTRACT 2).
"Başkasının payını öde" has the line "Arkadaşınıza giden onay koduyla onun payını siz ödersiniz.".
8.8 Car days are full 24 hours, a started day counts (CAR-RENTAL-CONTRACT). When the chosen return hour adds a day the
form says so (app and web): "6 gün ücretlenir. 30.01 09:30'a kadar bırakırsanız 5 gün ödersiniz.". The default hours of
both clients are the same for pickup and return.

## 9. Searching, orders and documents on the web (and their twins in the app)

9.1 The hotel tab of the home page has the same party field as the other searches, children reach `/hotels` as
`childrenAges`, "Son aramanız" restores all fields or says nothing.
9.2 Hotel search and page: no English text, no silent change. Without a check-out date the page asks for it. Rooms and
guests above the limit: "En fazla 10 oda ve 20 yetişkin seçebilirsiniz.". "Bu grup için uygun oda tipi yok" says why: the
largest room and how many rooms are free.
9.3 The booking document lists every passenger with seat and booking code, not only the account owner. After a cancellation
neither ticket nor QR is shown, "E-bileti göster" appears only for paid, not cancelled items.
9.4 One wording for refunds everywhere: "₺5.800,00 iade edildi. Tutarın kartınıza yansıması bankanıza göre birkaç iş günü
sürebilir.".
9.5 "Kirala" without an approved licence opens an explanation with a button to the licence form before anything is sent.
An error of a car card appears in that card next to its button, not at the top of the page 5000 px away.
Car cards say "Onaylı ehliyet gerekir" for people without one. While a licence is under review the cart offers "Aracı
çıkarıp kalanını satın al".
9.6 Place search finds districts and regions people really type (Kapadokya, Kaş, Alaçatı, Side, Ölüdeniz, Uludağ) and shows
where they lead: "Kapadokya (Nevşehir)".
9.7 A shared hotel link carries dates and party. One order gives one confirmation notification.
9.8 Two cancellation sentences on one card must say the same day. The rule is computed once.

## 10. Money shown to Waylo's staff (payment-service, admin payments, payouts and withholding pages)

10.1 The red "Mutabakat tutmuyor" on `/admin/payouts` is a false alarm: the page reads `data.reconciles`, the flag is on each
currency row (`balances[i].reconciles`). The page shows the warning only for a row whose flag is false, with its currency.
The response type in `lib/admin.ts` describes the real answer, so the compiler catches this next time.
10.2 One order's money in one answer: `GET /api/admin/ledger/orders/{idOrCode}` (ADMIN, payment-service, gateway route
`/api/admin/ledger/**`). `idOrCode` is the full order id or the 8 character code every screen shows. Unknown: 404
`ORDER_NOT_FOUND` "Bu numarayla sipariş bulunamadı.", more than one match: 409 `ORDER_CODE_AMBIGUOUS` with the full ids.
Answer: payments (payer id, provider, status, amount, service fee part, refunded amount, times), items (vertical,
supplierOrganizationId, gross, commissionRate, commissionAmount, withholdingTaxAmount, supplierAmount, escrow status,
settlementReason, heldAt, releasedAt, refundedAt), totals (collected, refunded, commission, withholding, supplier share,
service fee, still held) and the ledger entries of today. `balanced` is true when collected equals the sum of its parts.
10.3 "Hesap hareketleri" searches by code or full id, opens with `/admin/payments?order=<id>` and shows the breakdown above
the ledger rows: one line per payment and per item, company names instead of ids, the totals at the end, and "Tutarlar
birbirini tutuyor" or the difference in kuruş. The ledger account names are Turkish.
10.4 The commission list per company shows names (`lib/org-names.ts`).
10.5 Withholding report: a month whose 26th has passed says "Beyan süresi 26.12.2026'da doldu.", a button "Bu ay" opens the
running month with "Ay henüz kapanmadı, tutarlar değişebilir.".

## 11. People can reach Waylo before they buy or apply (crm-service, support and application pages, web and app)

11.1 A support case needs no order. `POST /api/me/support-cases` takes either `orderId` (as today) or `topic`: `GENERAL`
"Genel soru", `BEFORE_ORDER` "Satın almadan önce bir soru", `ACCESSIBILITY` "Erişilebilirlik ve özel ihtiyaç", `BUSINESS`
"İşletme başvurusu ve panel". Both or neither: 400. New crm migration: `order_id` nullable, `topic` nullable, a check that
exactly one is set. A case without an order belongs to Waylo alone (no supplier organization, never visible to partners).
At most 5 open cases without an order per person (every status but CLOSED counts): 422 `SUPPORT_LIMIT` "Kapanmamış 5
talebiniz var. Yenisini açmadan önce birini kapatın.". Messages, answers, mails and closing work as today, mails say the
topic where they say the order today.
11.2 `/support` (web) and the support screen of the app get "Yeni talep": topic, subject, message. The empty state offers it
instead of sending people to their orders.
11.3 The partner support page has two parts: customer cases (as today) and "Waylo'ya yazın" with the person's own BUSINESS
cases. The page after "Başvuru alındı" and the "Başvurunuz inceleniyor" box link to it.
11.4 One text about support: the working hours sentence stays, "Destek kanalları ... henüz belirlenmedi" becomes "Telefonla
destek henüz yok. Talebinize bu sayfadan yanıt verilir." (web and app).
11.5 Private persons learn before they apply that private car listings are closed: public `GET /api/car-settings` with
`{individualListingsOpen}` (car-rental-service, gateway route), `/isletme` and the application form show, as soon as car
rental and "Şahıs" are chosen: "Şahıs araç ilanları yasal düzenleme tamamlanana kadar satışa kapalı. Şimdi başvurursanız
aracınız açılış gününe kadar müşterilere gösterilmez.". `/isletme` lists the documents per kind of business and per legal
form, not in one row.
11.6 notification-service: sender address, name, SMTP host and port come from the environment (`MAIL_FROM`, `MAIL_FROM_NAME`,
`MAIL_HOST`, `MAIL_PORT`), today's values stay the defaults, `.env.example` and the compose file name them.

## 12. Found in the live check (31.12.2026 07:00, web, app, hotel-service, notification-service)

12.1 A district chosen in a city box survives the planner too. `/plan?city=Antalya&area=Kaş` (web) and the plan tab of the
app show the district's hotels first with the headings of 9.6 ("Kaş (1 otel)", "Antalya içindeki diğer oteller"), the list
heading names both ("Kaş (Antalya) otelleri"), and a hotel page, a changed sort or party and the way back keep the district.
`GET /api/hotels/cities` returns the district's own hotel count on a row with a `label` (today "Kaş (Antalya) · 10 otel" is
the count of the whole province). A district without a hotel (or none that fits the party) keeps the 9.6 text: "Kaş bölgesinde aramanıza uygun otel bulunamadı, Antalya içindeki otelleri gösteriyoruz."
12.2 The planner sends the whole party to the bus search. Seats needed = adults + children (2-17), a baby (0-1) sits on a lap
(the label of the party picker). Hint on the bus page: "Planınızda 2 yetişkin, 1 çocuk, 1 bebek var: 3 koltuk seçin. Bebek
kucakta yolculuk eder." (parts that are 0 are left out, the last sentence only with a baby). When the cart holds a planned
bus leg with fewer seats than needed, the transport step and the cart say "Planınızda 3 kişi için koltuk gerekiyor, bu
seferde 2 koltuk seçtiniz.". A hint, never a block. Old links with only `adults` keep working.
12.3 Hotel nights and travel days are compared. The planned outbound leg (bus or flight) arrives on a later Istanbul day than
the check-in day: "Otele 21.01 saat 05:00'ten sonra varırsınız, 20.01 gecesi yolda geçer." The return leg leaves before the
check-out day: "Dönüşünüz 22.01, otel çıkışınız 23.01: son gece otelde kalmazsınız." Shown in the transport step under the
chosen leg and in the cart under the item. On the bus list opened from the planner a trip that arrives after the check-in day
says "Ertesi gün varır, ilk gece yolda geçer". Information only, no date is changed for the customer.
12.4 Every mail, notification and screen speaks to the customer and the partner as "siz". Known today: verification and
welcome mail ("Hesabını etkinleştirmek için", "Hoş geldin", "Seyahatini paketle"), friend request, all split bill texts
("seninle", "payın", "siparişin"), the app's verification screen ("E-postanı doğrula") and split screens ("Payın"). The page is
called "Seyahatlerim" in the menu, so texts say "Seyahatlerim sayfasında", not "Siparişlerim". No space before a comma or an
exclamation mark after a name. The slogan becomes "Seyahatinizi paketleyin".
12.5 A time in a mail is always a Turkish date and time. `SPLIT_INVITED` prints "son gün 1798775945.069197000" today because an
Instant arrives as a number: the reader accepts numbers and ISO texts, the text says "01.01.2027 saat 06:59'a kadar". Check
every event field that is an Instant on the producer side.
12.6 The bell merges rows without a booking too (friend request: EMAIL and PUSH): same subject, same first line of the body,
other channel, within 2 minutes.
12.7 App: the keyboard's done key on the last field submits login, registration, verification and "Şifremi unuttum", and moves
to the next field before that.
12.8 Web page titles are Turkish and say where one is (WCAG 2.4.2): "Oteller | Waylo", "Sepet | Waylo", "Rezervasyonlar | Waylo
İşletme". Today every page is "Waylo - Travel Package Platform". Home page: "Waylo: otel, uçak, otobüs ve araç tek sepette".
12.9 The return bus search opened from the planner says "Dönüş tarihi", and the phone typed for the outbound is filled in.
12.10 A split order is refunded in the proportions people paid. SPLIT-BILL-CONTRACT 2 and 3 promise "pro rata to their paid
shares", the tiling of its 7.1 gives the whole money of one item to whoever's range covers it. Live 31.12: 15.250 TL in two
equal shares, the return bus (2.000 TL) cancelled, the owner got 2.000 and the friend nothing. New allocation for share
intents created from now on (pure function `ShareAllocation.allocate`, nothing else changes): with X = cumulative share
amounts, Y = cumulative item amounts in canonical order and T = order total, part(k, j) = F(X_k, Y_j) - F(X_(k-1), Y_j) -
F(X_k, Y_(j-1)) + F(X_(k-1), Y_(j-1)), F(x, y) = floor_to_kurus(x * y / T). Every row still adds up to the share, every column
to the item. Supplier part and platform cost of item j by the same cumulative rule over the shares: S_j(X_k) - S_j(X_(k-1)),
S_j(x) = floor_to_kurus(supplier_j * x / T), exact at x = T. If any part of the share would be negative (amounts under a few
kuruş), the share keeps today's tiling, and so do all shares of that order (decide from total, items and offsets only, so
every share decides alike). Rows already stored stay as they are, release and refund keep using the stored rows.
12.11 Everybody who paid hears about a refund, with his own amount. The cancel preview, the cancel answer and the cancel events
of a split order carry `payerRefunds` [{userId, displayName, amount}] from the stored rows (internal payment-service read).
Screens (web and app): "İade: ₺2.000,00. Gamze Ö. (siz) ₺1.000,00, Ahmet D. ₺1.000,00" instead of "İade: ₺2.000,00,
kartınıza". Each payer with an amount gets his own mail and notification ("Payınızdan ₺1.000,00 iade edildi. ..." plus the
9.4 bank sentence), the owner's mail lists the shares. Single payer orders do not change.
12.12 `GET /api/admin/orders?code=` answers 500 on PostgreSQL ("operator does not exist: uuid ~~ text"). Search the 8
characters as a UUID range (first and last id with that prefix, uses the primary key), with a test on a real PostgreSQL.
12.13 The money breakdown of an order (10.2) calls a payment that was voided before funding (status REFUNDED, no escrow and
ledger rows) collected, so 12 old orders look unbalanced. Such a payment counts as collected and fully refunded.
12.14 A payment is "Kısmen iade edildi" only when money of that payment went back.
12.15 Web orders page: a split order shows "Ödeme modu doğrulanamadı." because the single payment lookup is 404 for it (take
the mode from the split or say nothing). After an item is cancelled its voucher row says "Geçerli" until a reload. The booking
document gets the row "İade edilen" when something was refunded (web and app twin).
12.16 Admin money screens speak Turkish: "Vertical", "capture into escrow", "hosted payment mismatch", "cancel", "8.00%" (say
%8), "Ödemeler (payout)", "Komisyon oran".
12.17 DateField opens on a month that can be chosen: without a value and with a minimum (or maximum) outside the shown month it
starts at that limit. Today "Bitiş" opens on December 2026 after a start in March 2027 and the first month choice jumps back.
12.18 Hotel calendar of the panel: the range title is a Turkish date range, the result says "3 oda tipinde 90 gün kapatıldı."
(today "270 gün"), and the form closes after a success.
12.19 `/isletme` and the application pages say that the result also comes by e-mail (section 6 made it true).
12.20 A car search survives leaving the page. `/vehicles` keeps only `city` in the address, so a guest who signs in after
"Kirala", or a customer sent to the licence form, comes back to empty dates. The address carries city, branch, pickup and
return date and time, return branch and driver age (like `/hotels` does), the page searches again when it opens with complete
dates, and the licence section shows "Araç aramanıza dönün" when the person came from a search (same-site path only).
12.21 A split order with a service fee can be paid. Live 31.12: one internal flight 1.670 TL + fee 49 TL, two shares of 859,50:
the first share is captured, the second answers 400 "Share range [859.50, 1719.00) is outside the order total 1670.00", so no
order with a flight can be shared since the fee exists. The shares tile the ORDER total (items plus fees), so the allocation
has a column for every fee too: same formula F over all columns, a fee column has no supplier part, it is Waylo's revenue.
Every share pays its part of every fee, the rows remember it, the provider gets baskets that add up to each payment exactly
(same place of the fee as in a single payment), the ledger books the fee like for a single payer. A fee that goes back (the
airline cancelled, order never confirmed) goes back to every payer from his own payment and his own item reference, a normal
cancellation keeps the fee as today. Existing rows without a fee part keep today's behaviour.
12.22 The cancel preview of a late bus ticket in a split order says what the cancellation really does (money back, no coupon).

## 13. Several rooms in one booking (money, live 31.12)

Seen on the running stack: "2 oda, 4 yetişkin" offers only rooms for four people and charges the four-person price twice
(18.100 TL a night instead of two double rooms), "3 oda, 6 yetişkin" finds nothing, and "Tatil planla" says "boş oda
bulunamadı" in every city for five people or more. Both clients ask for the whole group (the app keeps adults between
`rooms` and `rooms x 4`), the server reads the numbers as the guests of EACH room.

13.1 `rooms`, `adults` and `childrenAges` describe the whole group, everywhere (availability, dated search, calendar,
discover, quote). The server spreads the group over `rooms` rooms of ONE room type: adults as evenly as possible (the first
rooms take one more), then every child goes to the room with the fewest people that may still take a child (the first one on a
tie). A room type fits when every room keeps its maxAdults, maxChildren and maxOccupancy. One class decides the split and all
callers use it. More rooms than adults is refused with 400 `ROOMS_EXCEED_ADULTS`, "Her odada en az bir yetişkin olmalı.". A
missing `adults` counts one adult per room. One room behaves exactly as before.
13.2 Price of a night = the sum over the rooms of the rate for the people in that room (OccupancyRateResolver as today), total =
the sum of the nights. `nightly[].amount` is the price of that night for ALL rooms (until now one room, so the list did not
add up to the total). Offers and quotes carry `roomGuests: [{adults, children}]` in room order, `occupancy` stays the whole
group. Stored quotes and orders do not change.
13.3 `NO_ROOM_TYPE_FOR_GROUP` carries `roomsNeeded`: the smallest number of rooms (at most 10, at most the adults) with which
an active room type of the hotel fits the group, null when no number helps. Clients say "Bu otelde bu kişi sayısı için en az 3
oda gerekir." with a button "3 odayla göster" that repeats the search. When `roomsNeeded` is null the 9.2 text stays.
13.4 `GET /api/hotels/discover` takes `rooms` (1..10, default 1) with the same rule, the calendar already has it.
13.5 The planner (home form "Tatil", step 1 in the app, results, hotel step, calendar, quote, package flows that open the
planner) has the field "Oda". Until the customer changes it, it follows the party: people (adults, children, infants) divided
by 4, rounded up, never more than the adults. A changed value stays, kept between 1 and min(10, adults). It travels in the
address (`rooms`, left out when it is the default) and in the saved plan, a plan or link without it uses the default. The
result subtitle names it from two rooms on ("Önümüzdeki 30 gün · 6 yetişkin · 2 oda"). More rooms can help while more than two
people share a room and rooms < min(10, adults). Only then an empty result says "Bu dönemde bu kişi sayısı için 2 odada yer
bulunamadı." with the button "3 odayla ara" (a couple in one room keeps today's text). With a budget the budget text stays and
the button is shown under the same condition. The hotel search lists (`/hotels`, app tab "Otel") do the same with "Bu tarihlerde
bu kişi sayısı için 2 odada yer bulunamadı.".
13.6 From two rooms on, the room cards and the quote page say who sleeps where (the booking document keeps "2 gece, 2 oda",
orders do not store the split): "Her odada 2 yetişkin"
when all rooms are equal, else "1. oda: 3 yetişkin, 2. oda: 2 yetişkin" (children: "2 yetişkin, 1 çocuk"). Prices per night in
lists and on the map card are for the whole group and say so from two rooms on ("2 oda, gecelik").
13.7 The hotel search forms (home tab "Otel", `/hotels`, hotel page, app) never allow more rooms than adults: raising the
rooms raises the adults, like the app does today. The app's tab "Otel" allows up to 10 rooms and min(20, rooms x 4) adults, today it stops at 5 rooms.

## 14. A service that does not answer (live 31.12)

Seen with the paused flight-seat-inventory-service: the gateway waited longer than 100 seconds without an answer, the app showed
"Yükleniyor..." for more than a minute, nobody was told anything.

14.1 The gateway has a connect timeout (5 s) and a response timeout of 150 s, longer than the slowest real chain (a Duffel order),
so a hanging service ends in 504 and never keeps connections open for ever.
14.2 Web and app: a GET that has no answer after 45 s ends like an unreachable server, with "Servis şu an yanıt vermiyor. Biraz
sonra yeniden deneyin." and the retry the screen already has. Only GET: a POST may have moved money, it waits for the gateway.
