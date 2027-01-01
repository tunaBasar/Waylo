# TOUR-TRUST contract (D135): a tour a careful person dares to buy

Personas 01.01.2027: y7 (first tour online, 6/10), y9 (counts every kuruş, 5/10), s4 (the agency). Builds on
DECISIONS-3112-CONTRACT 8 (tours) and LEGAL-DRAFTS-CONTRACT (texts of worker ox). Flyway: package-booking V48, V49.

## 1. Compulsory package tour insurance (rule in force)
Sources, only what they say:
- 1618 sayılı Seyahat Acentaları ve Seyahat Acentaları Birliği Kanunu m.12: in package tours sold in Türkiye the agency
  insures its liability for services promised to the customer that are not given or not given as promised, the agency's
  bankruptcy included.
- Seyahat Acentaları Yönetmeliği (RG 05.10.2007, 26664) m.4/1-ı: the insurance is at least the package tour price;
  m.4/1-h: the "zorunlu sigorta poliçesi sertifikası" is the document given to the insured customer; m.40/1-e: a copy of
  the certificate is carried on the tour; m.44/1: the agency takes out the insurance and gives the certificate and a
  copy of the package tour contract to the customer.
- Paket Tur Sözleşmeleri Yönetmeliği (RG 14.01.2015, 29236) m.5/2-g: the information before the contract contains the
  compulsory insurance under 1618 and other insurances, if any; m.5/2-ğ: information on tour guiding.

Build: a third agency document `PACKAGE_TOUR_INSURANCE` ("Zorunlu paket tur sigortası") next to TÜRSAB and tax certificate:
insurer, policy number, valid from, valid until (required), file, PENDING -> APPROVED/REJECTED by operations, revocable.
Expiry like TÜRSAB: only an APPROVED policy whose period contains today counts.
- Publish needs it (409 `INSURANCE_MISSING`).
- Tours already on sale: choice `TourRules.INSURANCE_GRACE_UNTIL = 2027-02-01`. Until then a tour without a valid policy
  stays on sale and the partner sees a reminder with the date; from that day list, page and hold treat it like a missing
  TÜRSAB certificate (not on sale). Sold orders stay valid.
- Shown: tour page ("Zorunlu paket tur sigortası: {insurer}, poliçe no {no}, {from}-{until}"), the order's contract page
  (replaces "[Sigorta bilgisini acente ekleyecek]" for orders sold with a policy, old orders keep the placeholder) and the
  booking document. Snapshot at the sale in `order_items.tour_sale_json`.
- Demo: scripts/seed-tours.py uploads an invented policy ("ÖRNEK Sigorta A.Ş.", "ORNEK-0000-DEMO").

## 2. What a buyer asks (all optional, shown only when filled, old tours stay valid)
Tour fields (V49): `hotel` (text, "Göreme'de 4 yıldızlı otel ya da dengi"), `vehicle` ("46 koltuklu klimalı otobüs"),
`roommateRule` SINGLE_SUPPLEMENT | SHARE_SAME_GENDER, `tripPhone` (who answers on the way), `complaintContact` (where to
complain at the agency). Meals per plan day: `breakfast`, `lunch`, `dinner` ticks on each PlanDay (null = not stated).
Group size: the departure's capacity ("Grup en çok 40 kişi"), no new field. Partner form with examples, admin review shows them.
Texts of the rule: SINGLE_SUPPLEMENT "Yalnız katılan ya da oda arkadaşı turdan vazgeçen katılımcı tek kişilik odada kalır,
tek kişilik oda farkı uygulanır." SHARE_SAME_GENDER "Yalnız katılan ya da oda arkadaşı turdan vazgeçen katılımcı, acentenin
ayarladığı aynı cinsiyetten bir katılımcıyla odasını paylaşır." Waylo charges nothing after the sale; the fee of a
dropped room mate is the agency's matter (AVUKAT-ICIN).
Complaints, always: the agency's contact when given, then Waylo support, then Tüketici Hakem Heyeti / Tüketici Mahkemesi
(6502 m.68, m.73), as COMPLAINT_TEXT of the legal drafts.

## 3. Order and document of a tour
`tour_sale_json` at the hold: price lines (`2 x 6.900 = 13.800`, `Tek kişilik oda 1 x 2.200`, total = item total),
names in single rooms (traveller field `singleRoom`, count must equal `singleRooms`; old clients without names still
work), hotel, meals summary, meeting point, insurance. Web and app order page and booking document show them.

## 4. Two dates, one calm place
On the departure, when a minimum exists and free cancellation ends before the decision day: "{free}'ye kadar siz ücretsiz
iptal edebilirsiniz. Tur yeterli katılım olmadığı için yapılmazsa, bu tarihten sonra da ödediğinizin tamamı geri gelir."
True in code: an agency cancel refunds every paid hold in full (TourDepartureCancelService). "şu an 0 kişi" is not shown
at 0, the minimum line reads "En az 20 kişiyle kesinleşir."

## 5. Cancellation texts agree with the contract
Software: after the free day a customer cancel refunds 0. Page and order: "Bu tarihten sonra yaptığınız iptalde iade
yapılmaz. Öngöremediğiniz zorunlu bir durumda Yönetmelik m.16/4 hakkınız saklıdır, destek sayfasından yazın." The legal
question (is 100 % "makul", certificate per customer) goes to AVUKAT-ICIN. A tour-only order's contract page, tab, link
and print say "Paket tur bilgi formu ve paket tur sözleşmesi", never "mesafeli satış".

## 6. Search
"Nereye" suggestions also from tour titles and regions: a place list entry per region of goat's alias table when there,
else the built-in `TourSearch.REGIONS` (Kapadokya -> Göreme, Ürgüp, Uçhisar, Avanos, Nevşehir). Free text already matched.

## 7. Points and reviews (y9), split
- Earn rule in code (crm LoyaltyService): floor(paid TL) x 1 point, credited when the item is used (REDEEMED), 100 points
  = 1 TL. 10.799 TL -> "Bu siparişten 10.799 puan kazanırsınız (107,99 TL değerinde), hizmeti kullandığınızda eklenir."
  on cart, order and account (pending = paid, not yet used items). Checkout "Puanlarımı kullan" is hidden at balance 0,
  a line says why: "Puanla ödeme, bakiyeniz olduğunda burada açılır."
- Reviews: "Ayşe K." and "Doğrulanmış konaklama"; who may write: a guest whose stay is completed.
- GET /api/orders/{id}/split: 200 with `data: null` when no split (was 404), old callers treat null as "no split".
