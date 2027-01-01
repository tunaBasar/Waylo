# HOTEL-ARRIVALS-CONTRACT (D133)

"Who comes today and tomorrow" for hotels.

## 1. Own sales (telephone, WhatsApp, walk-in, other site)
- hotel-service V25 adds to `hotel_own_sales`: `guest_phone`, `persons` (1-60), `source` (PHONE, WHATSAPP, WALK_IN,
  OTHER_SITE), `updated_at`, `guest_data_cleared_at`. Everything optional; old rows stay valid.
- `PUT /api/hotels/{hotelId}/own-sales/{id}` corrects the guest details (name, phone, persons, source, note), for
  RESERVATION_REDEEM (owner, hotel owner, manager, staff). Dates, room type and rooms do not change (take back and enter
  anew), so the allotment rule stays exactly as before.
- `POST /api/hotels/{hotelId}/own-sales` (write a phone booking) is RESERVATION_REDEEM too (y6, 01.01.2027): the form sits in
  "Gelenler" and opens from Siparişler (`/partner/arrivals#telefon-rezervasyonu`). Taking a sale back, the calendar, prices
  and closing days stay ROOM_MANAGE.
- Personal data: shown only to the hotel (list GET is RESERVATION_READ of the hotel's organisation). OwnSaleGuestDataPurgeJob
  clears guest name, phone and note 30 days after check-out, the same period as the group passenger lists. Named in the
  privacy text ("Ne kadar saklıyoruz").

## 2. "Gelenler" (/partner/arrivals)
- package-booking `GET /api/partner/organizations/{org}/hotel-arrivals?hotelId&day&kind=ARRIVING|DEPARTING|IN_HOUSE&q&page&size`,
  RESERVATION_READ, one query per list and page (max 100), name search. Confirmed stays incl. "Gelmedi", no amounts.
- y6: a stay whose order holds no guest name (optional at booking) carries `bookerName`, the customer's crm display name
  ("Barış K.", one batched crm call per page, left out when crm is down); the customer id is not sent. The row shows the
  lead guest, then the further guests per room (V50), else "Barış K. (rezervasyonu yapan)", else "Sipariş #..., misafir
  adı girilmedi".
- The page adds the hotel's own sales of that day and the special requests (names per room, text) of goat's
  `/special-requests` when present. Shows names, room type, rooms, persons, nights, "Waylo'dan ödendi" or "Kendi satışınız
  (kaynak)", phone (own sales only: Waylo hotel orders store no phone), "Giriş yaptı, 14:20" or "Kodu okut", print.
- Menu entry for every hotel role; the start page of a member with only HOTEL_STAFF.

## 3. No-show (what the code does, no new rule)
VoucherService: a hotel code is valid from check-in day 00:00 until check-out day 12:00 (Istanbul). NoShowService: when it
is not scanned by then, the voucher becomes NO_SHOW, the item `cancelOutcome=NO_SHOW` with refund 0, and payment-service
releases the escrow to the hotel, whatever the cancellation policy. The list says this sentence.

## 4. Two taxes with the same amount
- Earnings: "Stopaj (%1)" is e-commerce withholding kept by Waylo from the payout and declared; not the accommodation tax.
- Customer order: the accommodation tax is inside the paid price and not charged again; the hotel pays it.
