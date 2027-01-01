# CHANGE-DATE-CONTRACT (D138, lane kurum, 01.01.2027)

Sources: y3-isitme-engelli (hotel), y1-is-insani (flight). Today a paid order has only "İptal" and "Destek talebi". No new money
rule: a date change is a new booking paid as today plus the free cancellation of the old item, refunded as today. No netting.

## 1. Who and which items

| Item | Condition | What the customer gets |
|---|---|---|
| HOTEL, CAR, BUS | order CONFIRMED, item not cancelled, caller is the order owner, order not split, cancel-quote says FULL_REFUND now | "Tarihi değiştir" |
| HOTEL, CAR, BUS | cancel-quote says a cost or not cancellable | the exact cost (or "iptal edilemez") and "Destek talebi aç", topic "Tarih değişikliği" |
| FLIGHT, TOUR | always | "Bu kalemde tarih değiştirilemez", its cancellation rule, the same support request |
| Split order | always | the button is hidden: "Bölüşülen siparişte tarih değişikliği için destek talebi açın" (proposal: exclude, the shares of others would have to move) |

Proof of the refund before the click: `GET /api/orders/{id}/items/{itemId}/cancel-quote` (OrderServiceImpl.itemCancelQuote for HOTEL, CAR,
BUS, TOUR) asks payment-service escrow `preview` with the item's policy; `POST .../cancel` (itemCancel) uses the same preview, so the
shown refund is the refund. FLIGHT (Duffel) has its own quote and is out of scope.

## 2. States (new table `date_changes`, package-booking, next free number from goc.py; needed so a closed page does not lose it)

`date_changes(id, customer_id, old_order_id, old_item_id, new_order_id, status, created_at, updated_at)`, one OPEN row per old item.

- STARTED: the customer chose new dates and a new order exists (PENDING). Old item untouched.
- PAID: the new order is paid (read from the order, not stored twice). Step 2 is waiting. Order page of the old order shows
  "Eski rezervasyonunuz hâlâ geçerli", the button "Eski rezervasyonu iptal et" and the free-cancellation deadline.
- DONE: the old item was cancelled through the existing itemCancel (refund as today).
- KEPT: the customer chose to keep both (after a cost appeared). Nothing is cancelled.
- ABANDONED: the new order expired or was cancelled unpaid. Old item untouched, row closed.
Nothing moves by itself: no job cancels the old item, the customer presses each step.

## 3. Steps and failures

1. Before start: cancel-quote of the old item. If the free deadline ends within 24 hours the page says the time before search.
2. Search: the same hotel (hotelId, room type, party, special request, guest names), the same car class at the same branches,
   or the same bus route and passengers; only dates are new. Shown: old total, new total, difference (info only, two payments).
3. `POST /api/orders/{oldOrderId}/items/{itemId}/date-change {newOrderId}`: owner, rules of section 1, stores STARTED.
4. The new order is paid on its own order page as today (legal box, invoice, pay). Result shown.
5. `POST /api/me/date-changes/{id}/complete {confirmCost?}`: requires the new order paid, asks cancel-quote again. FULL_REFUND:
   itemCancel, DONE, result shown. Cost now (deadline passed between steps): 409 with the exact cost, nothing cancelled; the
   customer chooses "Ücretiyle iptal et" (complete with confirmCost=true) or "İkisini de tut" (`.../keep`, KEPT).
6. Step 5 fails (network, escrow): the row stays PAID, the banner and button stay on the old order, a retry is idempotent
   (a cancelled item returns DONE).
`GET /api/me/date-changes?open=true` feeds the banner on web and app. Support request: crm topic DATE_CHANGE "Tarih değişikliği"
(crm next free number for the CHECK list), body prefilled with order code, item and wished dates; companies see it in their list.

## 4. Shared with D139 (turkey)

The search link "aynı otel / aynı güzergâhta başka tarih" is one helper and one component (web and app twins), used here and by
"Şimdi ne yapabilirsiniz?" for items a company cancelled.

## 5. Approved additions (hog, 01.01.2027)

1. The old booking can block the new one (same room or car, overlapping dates): when the search finds nothing and the dates
   overlap the old booking, the page says "Eski rezervasyonunuz bu günlerde aynı odayı tutuyor olabilir" and offers the support
   request. Never cancel first.
2. `complete` with a cost: the body carries `seenRefund` (what the customer saw); the server compares it with the fresh quote and
   answers 409 with the new amount when it differs. `confirmCost=true` alone is not enough.
3. `newOrderId`: same customer, same vertical and same product (hotel: same hotel; car: same company; bus: same route), not linked
   to another old item, PENDING or CONFIRMED.
4. Before the start: "Yeni rezervasyon için X ödersiniz, eskisi için Y kartınıza iade edilir" (Y from the quote, so a kept service
   fee shows), and that a promo code of the old order is not taken along.
5. Never for an item that has started or is checked in. 6. Split orders are excluded. Companies see only the support request.
Numbers: package-booking V52 (`date_changes`). crm topic DATE_CHANGE comes with ox's V15.
