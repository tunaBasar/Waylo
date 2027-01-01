# Special requests contract (D129, 01.01.2027)

Families asked where to write "bebek yatağı", "oto koltuğu", "yan yana oda", a blind customer where to say that he comes
with a guide dog. Couples could enter only one guest name per room. This contract adds one optional "Özel istek" per
HOTEL, CAR and BUS order item, further guest names per hotel room, and the company's answer. Owner: lane ozel-istek.

## 1. Data (package-booking-service, Flyway V45; V44 may be taken by lane ox)
Table `order_item_special_requests`, one row per order item (primary key `order_item_id`, so at most one request per item):
`order_id`, `customer_id`, `supplier_organization_id` (copied from the item, row level security like `order_items`),
`vertical` (HOTEL, CAR, BUS), `request_text` (1..500 characters or NULL), `guest_names_json` (HOTEL only, see 4),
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
  CAR or BUS). Empty text and no names deletes the row. Package orders: HOTEL/CAR/BUS items of the create response are in
  the same relative order as the HOTEL/CAR/BUS lines of the request (FLIGHT and TOUR lines skipped); the clients zip them.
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
`guestNames`: per room a list of further names ("Diğer misafirler, isteğe bağlı"), at most the room's party minus the
lead guest, each 2..100 characters, letters, spaces, apostrophes, dots and hyphens. Names only: no birth date, no identity
number (the hotel registers those at check-in). Shown to the hotel, on the order page, the document and both mails.

## 5. Abuse and personal data
- Text: trimmed, 1..500; rejected with 422 `SPECIAL_REQUEST_INVALID` when it contains `<` or `>` or a link (`http`,
  `www.`, `://`, or a word that looks like a domain, e.g. `x.com`). Mails are plain text and the text is never turned into
  a link. At most 10 writes per item (`SPECIAL_REQUEST_LIMIT`), answers once.
- The text is never logged (exceptions and logs carry codes and ids only). KVKK: the text may contain health data (m.6);
  the fields do not ask for it. It is erased (`request_text`, `answer_note`, `guest_names_json` set to NULL,
  `erased_at` set) 30 days after the service ended, and by the next nightly run (03:35) when the order was cancelled, failed
  or expired. Privacy text (legal drafts, web and app twin, version taslak-2027-01-01-2) and docs/AVUKAT-ICIN.md (question 16)
  name it. The outbox keeps the paid event with the text until its normal clean-up (same as passenger names).
