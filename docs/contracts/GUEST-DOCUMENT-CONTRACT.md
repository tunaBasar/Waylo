# D142 "Misafire gönder" (lane ozel-istek)

Source: notes/feedback/2027-01-01/z5-hediye.md. Smallest solution, no server change of our own.

1. Offer (quote page, "Yalnız oteli ayır" panel): tick "Başkası için ayırıyorum"; the lead guest is then empty and
   must be typed (first and last name), never prefilled with the buyer. (The name is asked on the offer, so the tick
   lives there, not on the hotel page.)
2. Order: per paid, not cancelled hotel item "Misafire gönder". Web: /orders/{id}/misafir?item={itemId} (owner only,
   order API decides). App: GuestDocumentButton (PDF via the share sheet, and "Metni paylaş" via the system share).
   Content (lib/guest-document.ts, app twin features/orders/guestDocument.ts): hotel, address, phone (if stated),
   check-in and check-out date, the hotel's stated hours (else "Otel giriş saatini belirtmedi, özel istekle sorun."),
   guest names, QR and short code, "Yanınızda kimlik olsun". Never a price, never the payer. Large letters (16-26pt).
   No mail from Waylo to the guest and no public link: the buyer prints or shares it himself.
3. Hours and phone: GET /api/hotels/{id}/arrival-facts (lane D149, ox). lib/guest-arrival.ts has a small shim for the
   lines until ox's lib/hotel-arrival.ts (arrivalLines, arrivalMissingText) is on master; then the shim calls it.
4. Normal booking document, hotel rows: "Giriş ve çıkış saati", "Otel telefonu" (only when stated), "Ücretsiz iptal"
   (freeCancellationUntil of the order, not for cancelled items), "Yanınızda" (identity hint). The special request
   section says "Misafirler", never the form label "Diğer misafirler, isteğe bağlı". The seller box leaves out an
   unknown licence number ("Turizm işletme belgesi no: eklenecek" is never shown); tours keep the TÜRSAB line.
5. One share component (components/ShareSheet.tsx) for hotel, tour, package and the guest text: phone (coarse pointer
   and navigator.share) = system share; desktop = the full link or text in a field, "Kopyala" ("Bağlantı kopyalandı"),
   WhatsApp (wa.me) and e-mail (mailto) links. Hotel links carry dates and party (hotelSharePath).
