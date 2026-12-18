# BOOKING-DOCUMENT-CONTRACT (D116, 14.12.2026)

A customer keeps a booking confirmation as a PDF (hotel check-in, visa application, travel insurance): shared from
the phone, printed or saved as PDF on the web. Built on the client from what the order and voucher APIs already
return; no backend change.

## 1. Content (one A4 document per order; formal Turkish; black text on white; the word "Waylo" as text, no images)
- Title "Rezervasyon belgesi", the order number as the order detail shows it, order date, customer name and e-mail.
  Only for orders that were paid (CONFIRMED, also with some items cancelled); other orders show no button.
- One section per item, in the order's order, headed by its kind (Otel, Uçuş, Otobüs, Araç kiralama) and with the
  facts the order detail shows today, nothing more:
  - hotel: hotel name, address and city, check-in and check-out dates with nights, room, guests (lead guest).
  - flight: airline and flight number, route with times, PNR, ticket numbers, passengers with type (D115), seats and
    bags (D112).
  - bus: company, route, departure, seats, passengers.
  - car: pick-up and return branch and time, vehicle, driver.
  - the item's price; a cancelled item says "İptal edildi" and shows no QR.
  - the item's QR code (code from GET /api/orders/{id}/vouchers) as an SVG with the code under it.
- Totals as the order detail shows them (items, discounts, service fees, paid total) and the payment date.
- Notes: "Bu belge bilgilendirme amaçlıdır, fatura yerine geçmez." and "Oluşturulma: 14.12.2026 13:52" (now).
- Missing fields are left out; never placeholder or sample values.

## 2. Clients
- Pure builder in both clients, same output: `bookingDocumentHtml(order, vouchers, now)` returns a full HTML page
  (inline CSS, A4 print rules, system fonts that carry Turkish letters, every user text HTML-escaped).
- App (expo-print, expo-sharing and qrcode are installed): order detail (`mobile/src/app/(tabs)/orders/[id].tsx`)
  gets a secondary button "Rezervasyon belgesi": builds the HTML, `Print.printToFileAsync({ html })`, then
  `Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: 'Rezervasyon belgesini
  paylaşın' })`. While working the button reads "Hazırlanıyor..." and is disabled; on failure a quiet line "Belge
  oluşturulamadı. Lütfen tekrar deneyin."
- Web: the order detail gets "Rezervasyon belgesi", a link to `/orders/[id]/belge`: the same content as a page with
  print CSS and a button "Yazdır veya PDF olarak kaydedin" (window.print(); hidden when printing). Signed-in owner only
  (the existing order API decides).
- Tests: jest and node:test for the builder (escaping, each vertical's facts, cancelled item without QR, totals,
  Turkish dates and money, no button state for unpaid orders).

## 3. Done when
jest and node:test pass, the app shares a PDF on the emulator (share sheet screenshot), the web page prints (screenshot),
then the phone.

## 4. Structured hotel and car lines (D120, 18.12.2026)
Section 1 asks for the hotel address and city, the guests with the lead guest and the car branches; the first build
showed hotel and car items only as the order's description text. Visa and insurance forms need the hotel address and
the guest name, so they come from the APIs now. Old orders keep today's look (no backfill, nothing invented).
- package-booking V30: `order_items.hotel_id uuid` and `order_items.return_branch_id uuid`, nullable, set when a HOTEL
  or CAR item is created from its hold (every creation path: single hotel and car orders, the cart checkout,
  curated packages). The customer order API (`OrderItemResponse`) adds `hotelId` (HOTEL), `pickupBranchId` (CAR, the
  item's productRef) and `returnBranchId` (CAR); null elsewhere and on old rows. Partner and internal responses stay.
- car-rental: public `GET /api/car-branches/{id}` returns the same `PublicBranchResponse` as the public list for a
  branch the list would show, else 404 `BRANCH_NOT_FOUND`. Gateway: public GET route `/api/car-branches/*` next to
  `/api/car-branches`; `scripts/check-gateway-routes.py` passes.
- Clients (both builders stay identical): the callers (app `BookingDocumentButton`, web `/orders/[id]/belge`) fetch
  `GET /api/hotels/{hotelId}` and `GET /api/car-branches/{id}` for the pickup and return branch in parallel, best
  effort, and pass the results into the pure builder (like `packageTitle`); a failed call only leaves its rows out.
- Hotel rows: "Otel" (name), "Adres" (address, city), "Konaklama" (today's description: room, dates, nights, rooms),
  "Giriş" and "Çıkış" (dd.MM.yyyy from checkIn/checkOut), "Misafirler" ("2 yetişkin, 1 çocuk" from adults and
  childrenCount), "Misafir adı" (guestFirstName guestLastName). Car rows: "Araç" (description), "Alış yeri" (branch name,
  address), "Alış" (time), "Teslim yeri", "Teslim" (time). Every missing value leaves its row out.
- Tests: Gradle (V30 columns set on each creation path, response fields, null on old rows; branch by id 200/404;
  gateway route), jest and node:test (new rows, missing data, escaping, caller best effort with a failed fetch).
