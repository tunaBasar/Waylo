# ITEM-CANCEL-CONTRACT (D105, 11.12.2026)

Decision D105: a customer can cancel one hotel, car or bus item of a confirmed order on its own. Until now only a
ticketed DUFFEL flight had an item cancel (DUFFEL-ADAPTER-CONTRACT 3.5); a hotel + flight order could not be cancelled
at all once the flight was ticketed (the flight escrow item is already settled, so the whole-order cancel answers 422
ESCROW_ALREADY_RELEASED), and IYZICO-CONTRACT 7 ("one of two items cancelled") could not be tested. The escrow side is
already per item (payment-service EscrowService.cancel per order item), so only package-booking and the two apps change.

## 1. API (package-booking-service, OrderItemCancelController)

1.1 `GET /api/orders/{orderId}/items/{itemId}/cancel-quote`, owner only:
- DUFFEL flight items: unchanged (3.5 quote with quoteId and expiry).
- HOTEL, CAR and BUS items of a CONFIRMED order: `CancelQuoteResponse` with `quoteId` null, `refundTry` = what the
  customer gets back for this item under its cancellation policy now (the escrow preview, the same rule as the
  whole-order cancellation-preview: full refund inside the free window, 0 after it or for NON_REFUNDABLE),
  `refundTo` as the whole-order cancel reports it (the card), `expiresAt` null, supplier fields null, `message` the
  item's policy line or null.
- Other items (non-DUFFEL flights, items already cancelled, orders not CONFIRMED, split open, checked in): the
  existing error codes (409 CANCEL_NOT_AVAILABLE, SPLIT_OPEN, ...), no new ones unless needed.
1.2 `POST /api/orders/{orderId}/items/{itemId}/cancel`, owner only: the body is optional; `quoteId` is required only
for DUFFEL items. For HOTEL, CAR and BUS it cancels at once:
- escrow cancel of that item (refund through the provider inside the free window, release to the partner otherwise);
- the item's inventory is given back exactly as the whole-order cancel does for that vertical (hotel hold or booking,
  car rental, bus seats), the item's vouchers are voided, the item ends CANCELLED;
- the order stays CONFIRMED while another item is still active and ends CANCELLED when none is left (the same end
  state, events and e-mails as the whole-order cancel);
- a second call for the same item answers 409 with the existing "already cancelled" style code; answers 200 with the
  final `CancelQuoteResponse` (refundTry = refunded amount).
1.3 The whole-order cancel and its preview stay unchanged.

## 2. Apps (web orders page, mobile order detail)

2.1 For a CONFIRMED order with more than one active item, or with an item already cancelled on its own (then the last
active item is cancelled the same way, and the order ends CANCELLED), every active HOTEL, CAR and BUS item gets its own
cancel action next to its details, with the DUFFEL pattern: "Bu oteli iptal et" / "Bu aracı iptal et" / "Bu bileti iptal et" ->
the quote -> a confirm block with the refund line and "İptali onayla" / "Vazgeç". Refund line: "İade: ₺X, kartınıza"
when refundTry > 0, "Bu iptalde iade yapılmaz: iptal koşulu gereği tutar işletmeye ödenir." when it is 0.
2.2 Single-item orders keep "Siparişi iptal et". When the whole-order cancel cannot work (an item is already settled,
e.g. a ticketed flight), the order does not offer "Siparişi iptal et"; the per-item actions remain.
2.3 After a successful item cancel the order reloads, the item shows "İptal edildi" with the refunded amount, and a
toast says "Otel iptal edildi" (car: "Araç iptal edildi", bus: "Bilet iptal edildi").

## 3. Tests

package-booking unit tests: a hotel + flight order with the flight settled, hotel inside the free window: the hotel is
refunded on its own item ref, the order stays CONFIRMED; the last active item cancelled: the order ends CANCELLED;
NON_REFUNDABLE hotel: released, item CANCELLED, refundTry 0; DUFFEL path unchanged; a second cancel: 409. App tests
for the quote/confirm block and the refund lines. Live: IYZICO-CONTRACT 7 "hotel + flight order, hotel cancelled".
