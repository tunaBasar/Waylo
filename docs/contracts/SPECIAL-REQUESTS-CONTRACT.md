# Special requests contract (D129, 01.01.2027)

Families asked where to write "bebek yatağı", "oto koltuğu", "yan yana oda", a blind customer where to say that he comes
with a guide dog. Couples could enter only one guest name per room. This contract adds one optional "Özel istek" per
HOTEL, CAR, BUS and TOUR order item (TOUR since V57, for the guide's departure list), further guest names per hotel room, and the company's answer. Owner: lane ozel-istek.

## 1. Data (package-booking-service, Flyway V45; V44 may be taken by lane ox)
Table `order_item_special_requests`, one row per order item (primary key `order_item_id`, so at most one request per item):
`order_id`, `customer_id`, `supplier_organization_id` (copied from the item, row level security like `order_items`),
`vertical` (HOTEL, CAR, BUS, TOUR), `request_text` (1..500 characters or NULL), `guest_names_json` (HOTEL only, see 4),
`status` (OPEN, ACCEPTED, DECLINED, NULL when there is only guest names), `answer_note` (at most 200), `edit_count`,
`created_at`, `updated_at`, `answered_at`, `erased_at`. Guest names live here and not in `order_items.room_guests_json`
(that JSON is written by hotel-service at the hold and the customer enters names after it).

## 2. Customer
- Booking step (web hotel quote, car offer, bus passenger form, planner, cart line; app twins): optional field "Özel istek"
  (500 characters, counter), quick choices that append a neutral sentence:
  HOTEL "Bebek yatağı rica ediyoruz.", "Geç giriş yapacağız, tahmini saat {saat}.", "Odaların yan yana olmasını rica
  ediyoruz.", "Sessiz bir oda rica ediyoruz.", "Tekerlekli sandalyeye uygun oda rica ediyoruz.", "Rehber köpekle
  geliyorum."; CAR "Bebek koltuğu rica ediyoruz.", "Çocuk koltuğu rica ediyoruz.", "Ek sürücü eklemek istiyoruz.",
  "Aracı geç saatte teslim alacağız."; BUS "Ön sıralarda yer rica ediyorum.", "Biniş sırasında yardım rica ediyorum.",
  "Rehber köpekle geliyorum.", "Tekerlekli sandalye kullanıyorum.".
  Next to it: "İsteğiniz firmaya iletilir, garanti değildir. Ücretli ise firma size önceden söyler." and the hint
  "Sağlık bilgisi yazmanız gerekmez." No field asks for an illness or a diagnosis. A request never changes a price.
- The text is kept in the client draft (form state, cart line) and sent right after the order is created:
  `PUT /api/orders/{orderId}/items/{itemId}/special-request` `{text, guestNames}` (owner only, order PENDING, item HOTEL,
  CAR or BUS). Empty text and no names deletes the row. Package orders: HOTEL/CAR/BUS/TOUR items of the create response are in
  the same relative order as the HOTEL/CAR/BUS/TOUR lines of the request (FLIGHT lines skipped); the clients zip them.
  A failed PUT leaves the order intact; the payment page and the order page show the field again while PENDING.
- `GET /api/orders/{orderId}/special-requests` (owner): `[{orderItemId, vertical, text, guestNames, status, answerNote,
  answeredAt}]`. Shown on the order page, the booking document (`/orders/{id}/sozlesme`) and in the confirmation mail.
- Flights: no field. The flight passenger form and the order page say: "Özel bir ihtiyacınız varsa (yardım, tekerlekli
  sandalye, rehber köpek) rezervasyon kodunuzla havayoluna doğrudan bildirin, mümkün olduğunca erken ve en geç uçuştan
  48 saat önce." No phone numbers.

## 3. Company
- `GET /api/partner/organizations/{orgId}/special-requests?status=OPEN|ALL` (RESERVATION_READ, paid orders only):
  `[{orderItemId, orderId, fulfillmentRef, vertical, description, startsAt, text, guestNames, status, answerNote,
  answeredAt}]`. The web partner orders page merges it by `orderItemId`: the request under the item and the badge
  "İstek yanıt bekliyor" while OPEN, a box "Yanıt bekleyen istekler (n)" on top with the answer form. The bus boarding
  list and the car rentals list show the request read-only by `fulfillmentRef` (= bus booking id, rental id). Hotels see
  arrivals in the orders list (the calendar shows availability, not guests).
- `POST .../special-requests/{orderItemId}/answer` `{decision: ACCEPTED|DECLINED, note}` (RESERVATION_REDEEM), once, only
  while OPEN: "Kabul edildi" / "Karşılayamıyoruz" plus an optional note (200, same text rules as 5). Event
  `SPECIAL_REQUEST_ANSWERED` (partner-events, token `specialRequestAnswered`, no request text on the bus, only the item
  description, decision and note) gives the customer a mail and an app notification.
- The company's new-order mail (ORDER_PAID) prints "Özel istek: ..." and "Misafirler: ..." under the item; the panel
  shows the badge (there is no other panel notification channel).

## 4. Guest names (HOTEL)
`guestNames`: one list per room, positional (`[[...room 1 without the lead guest], [room 2], ...]`, empty lists keep the
positions). Room k takes at most its party (room 1 minus the lead guest) from `order_items.room_guests_json`; without
the split one room with the item's party. With two or more rooms the clients ask right away "1. oda", "2. oda", ... (the
first name of rooms 2+ asked, further guests optional). Each name 2..100 characters, letters, spaces, apostrophes, dots
and hyphens. Names only: no birth date, no identity number (the hotel registers those at check-in). Shown per room
("1. oda: Ayşe Yılmaz; 2. oda: Ali Veli") to the hotel (orders list), on the order page, in the booking document and in
both mails. Guest names live in `order_item_special_requests.guest_names_json`, not in `room_guests_json`.

### 4.1 Change after payment (V50)
A paid HOTEL item's names (lead guest `leadFirstName`/`leadLastName` on the order item and the further names) can be
changed by the customer on the order page ("Misafir adını değiştir") until the check-in day (Istanbul, inclusive), free
of charge, at most 5 times; the request text cannot change after payment (422 `SPECIAL_REQUEST_CLOSED`), after the
check-in day 422 `GUEST_NAMES_CLOSED`. Every change is logged in `order_item_guest_name_changes` (old and new names, who,
when; erased with the request) and `names_changed_at` is set; event `GUEST_NAMES_CHANGED` (partner-events, token
`guestNamesChanged`) mails the hotel owners "Misafir adı değişti" with old and new names; the partner orders list shows
the chip "Misafir adı değişti (date)". Only hotels (no money, no airline rules).

## 5. Abuse and personal data
- Text: trimmed, 1..500; rejected with 422 `SPECIAL_REQUEST_INVALID` when it contains `<` or `>` or a link (`http`,
  `www.`, `://`, or a word that looks like a domain, e.g. `x.com`). Mails are plain text and the text is never turned into
  a link. At most 10 writes per item (`SPECIAL_REQUEST_LIMIT`), answers once.
- The text is never logged (exceptions and logs carry codes and ids only). KVKK: the text may contain health data (m.6);
  the fields do not ask for it. It is erased (`request_text`, `answer_note`, `guest_names_json` set to NULL,
  `erased_at` set) 30 days after the service ended, and by the next nightly run (03:35) when the order was cancelled, failed
  or expired. Privacy text (legal drafts, web and app twin, version taslak-2027-01-01-2) and docs/AVUKAT-ICIN.md (question 16)
  name it. The outbox keeps the paid event with the text until its normal clean-up (same as passenger names).
