# COMPANY-CANCEL-HELP-CONTRACT (D139)

Source: y5 (order 3b7797e2). The bus company cancelled the trip, the money was right, but nothing said what to do now.

## 1. Facts kept per item (package-booking V51)
`order_items.cancelled_by` (CUSTOMER | SELLER | WAYLO), `cancel_reason` (the text the customer got), `cancelled_at`, written
once by `CancelFacts.mark` where the outcome is written: customer order/item cancel and Duffel cancel = CUSTOMER; bus company,
agency tour and airline cancel (`sellerCancel`, `carrierCancelFlight`) = SELLER; licence deadline car cancel, failed confirm,
failed ticketing = WAYLO. Rows cancelled before V51 stay null and show no block. `OrderItemResponse` and
`AdminOrderResponse.Item` carry the three fields. `OrderCancelledEvent` carries `cancelledBy` and `orderActive`.
There is no path where a hotel cancels a booking today; the block shows for it as soon as such a path calls `CancelFacts.mark(item, SELLER, text)`.

## 2. Order page (web `components/CompanyCancelHelp.tsx`, app `features/orders/CompanyCancelHelp.tsx`)
Shown under the items for every item with an outcome and cancelledBy SELLER or WAYLO. Heading "Şimdi ne yapabilirsiniz?", then:
- who and why: the stored seller text, line by line; without text "Bu hizmeti firma/Waylo iptal etti.";
- money: the item's own outcome text (`itemOutcomeText`, same words as the item line, no new promise about days);
- one action, prefilled: BUS "Aynı güzergâhta başka sefer bul" (from, to, day, party from the seats), FLIGHT "Aynı güzergâhta
  başka uçuş bul", HOTEL "Aynı şehirde, aynı tarihlerde otel bul" (city read from the hotel, no city = no button), CAR "Aynı
  yerde, aynı tarihlerde araç bul" (branches and times), TOUR "Bu turun başka tarihlerini gör". The search pages show the
  nearest days themselves when the day is empty. App: bus and flight get the parameters, hotel and car open their tab.
- dependent items (BUS only): an active HOTEL or CAR of the same order whose city (read from the hotel or the branch) is the
  trip's arrival city and whose first day is the arrival day, or the trip's departure city and whose last day is the trip day:
  "Ova Butik Otel, 20-21 Ocak hâlâ geçerli. 18 Ocak 23.59'a kadar ücretsiz iptal edebilirsiniz." (deadline from
  `freeCancellationUntil`, only while it runs) with the existing item cancel panel, which shows the real refund before the
  confirm. Without a known city nothing is named. Nothing is cancelled by itself.
Pure helpers are twins: `frontend/src/lib/company-cancel-help.ts` = `mobile/src/features/orders/companyCancelHelp.ts` (a jest test compares them).

## 3. Mail and bell (notification)
Seller or Waylo cancel: the mail ends with "Şimdi ne yapabilirsiniz?", the one action sentence of the vertical, "Siparişinizdeki
diğer hizmetler geçerli. Gerekmiyorsa sipariş sayfasından iptal edebilirsiniz." when the order is still active, and the order link.
The bell text is first line + amount + the company's reason + the action sentence.
One event, one message: the two bell entries came from the same listener, the PUSH row (first line + amount) and the EMAIL row
had different first lines, so the bell did not merge them. A PUSH row whose line begins with the mail's first line is now the
same event; the shown PUSH row keeps the reason. Split payers keep their own "Payınızdan ... iade edildi" message.

## 4. Support case view (admin)
`useSupportOrderNow(orderId)` (components/admin/SupportOrderNow.tsx) gives a box "Siparişin şu anki durumu" with one line per
item ("Otel 05:17'de müşteri tarafından iptal edildi: ...") and `beforeSend` for SupportThread (ox, D134): the order is read
again before the reply goes out; changed since shown = the reply is held back with "Siz yazarken sipariş değişti...".
