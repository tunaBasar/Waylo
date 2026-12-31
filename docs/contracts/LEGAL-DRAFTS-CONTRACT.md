# LEGAL-DRAFTS-CONTRACT: legal texts as drafts (DECISIONS-3112 section 6, D123 answer 5)

Status: draft texts, not approved by a lawyer. Every page and the order documents start with "Taslak metin. Avukat onayından
geçmedi.". No company data is invented: every company value comes from one file with empty values and is shown as
"[... eklenecek]". Where the code has no rule (retention times, refund durations) the text says "[Süre belirlenecek]".

## 1. Sources (official, read on 31.12.2026)
| Rule | What we use it for | Source |
|---|---|---|
| 6502 Tüketicinin Korunması Hakkında Kanun, m.48 (mesafeli sözleşme), m.51 (paket tur), m.68 (hakem heyeti, mahkeme), m.73 (mahkeme) | Pre-information, contract, complaint ways | https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=6502&MevzuatTur=1&MevzuatTertip=5 |
| Mesafeli Sözleşmeler Yönetmeliği (RG 27.11.2014, 29188) m.2/2-f (paket tur kapsam dışı), m.2/2-h (yolcu taşıma: yalnız m.5/1-a,b,d, m.18, m.19), m.5 and m.6 (ön bilgilendirme, onay), m.9 (kalıcı veri saklayıcısı ile teyit), m.15/1-g (konaklama, araç kiralama, belirli tarihli boş zaman hizmeti: cayma yok) | Withdrawal exception, the box, the order page | https://ticaret.gov.tr/data/5d42aa1613b87632542a2db3/575c6563fca6dc205ef582989cec3272.pdf |
| 6563 Elektronik Ticaretin Düzenlenmesi Hakkında Kanun, m.3 (genel bilgi: unvan, MERSİS, adres, iletişim, meslek kuruluşu) | Company block in the footer, İletişim | https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=6563&MevzuatTur=1&MevzuatTertip=5 |
| 6698 Kişisel Verilerin Korunması Kanunu, m.5 (hukuki sebepler), m.9 (yurt dışına aktarım, 7499 s. Kanun m.34 ile yeniden yazıldı, RG 12.03.2024, yürürlük 01.06.2024, eski m.9/1 01.09.2024'e kadar), m.10 (aydınlatma), m.11 (haklar), m.13 (başvuru, 30 gün) | Gizlilik ve KVKK aydınlatma | https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=6698&MevzuatTur=1&MevzuatTertip=5 , https://www.kvkk.gov.tr |
| Aydınlatma Yükümlülüğünün Yerine Getirilmesinde Uyulacak Usul ve Esaslar Hakkında Tebliğ, m.5 | Content list of the notice | https://www.kvkk.gov.tr |
| KVKK Kurul kararı 2023/1041 (hizmeti açık rızaya bağlamamak) | Bus box wording: notice, not consent | https://www.kvkk.gov.tr/Icerik/7768/2023-1041 |
| Paket Tur Sözleşmeleri Yönetmeliği (RG 14.01.2015, 29236) | paket-tur page: m.5 brochure, m.6 contract, m.9 price change (20 days), m.10 essential change, m.11 cancellation, m.12-13 performance, m.15 transfer (7 days), m.16 termination (30 days, 14 day refund, 16/4 unavoidable circumstances) | https://ticaret.gov.tr/data/5d42aa1613b87632542a2db3/7116bd5e841e481e2e7c32f8146646d4.pdf |
| 1618 Seyahat Acentaları ve Seyahat Acentaları Birliği Kanunu | Agency licence (TÜRSAB belge no) placeholder | https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=1618&MevzuatTur=1&MevzuatTertip=5 |

Texts paraphrase the rules in our own words and cite article numbers. No passage is copied from a law.

## 2. Pages (6.1)
One source per platform, twin files identical in name and content (a test compares them):
`frontend/src/lib/legal-texts.ts` = `mobile/src/features/legal/legalTexts.ts`, company values
`frontend/src/lib/legal-company.ts` = `mobile/src/features/legal/legalCompany.ts`.
Slugs: `gizlilik`, `kullanim-kosullari`, `on-bilgilendirme`, `mesafeli-satis`, `iptal-iade`, `cerezler`, `hakkimizda`, `iletisim`, `paket-tur` (Paket Tur Sözleşmeleri Yönetmeliği m.5, 6, 9-16;
insurance only as "[Sigorta bilgisini acente ekleyecek]").
Web `/yasal` (list) and `/yasal/{slug}`, app `yasal` (list, under Hesap) and `yasal/{slug}`.

Facts the texts state, each read from the code:
- Collected: account (ad, soyad, e-posta, şifre özeti; Google ile giriş), traveller data per product (otel misafir adı, uçuş yolcu
  bilgileri ve pasaport, otobüs yolcu bilgileri ve T.C. kimlik no, ehliyet fotoğrafları), billing (telefon, adres, il, asked by
  the hosted payment), support messages, reviews, favourites, price alerts, friends and split shares, loyalty points, app push token.
- Card data is entered on the payment institution's page (iyzico hosted page), Waylo does not see the card number.
- Recipients: the provider of each item (otel, araç kiralama firması, otobüs firması), Duffel Technology Ltd. (UK) and the
  airline, the payment institution (iyzico), the e-mail sending provider, Expo push service (app), Google (only with Google
  sign in), the map tile provider (web: OpenFreeMap). Hosting provider is not in the code: "[Barındırma hizmeti sağlayıcısı eklenecek]".
- Retention rules in code: expired or revoked session renewal keys are deleted after 7 days (auth RefreshTokenPurgeJob). Account
  deletion replaces name and e-mail (AccountService.deleteAccount), orders and payments stay. The licence can be deleted by the
  customer. Everything else: "[Süre belirlenecek]".
- Also collected (round 2): bus passenger birth date and guardian name/phone under 18, tour participants, licence issuing country
  and the optional third file, the stored acceptance (version, time, channel), car return record with photos and the customer's
  objection, company invoice data, group requests with encrypted passenger lists (deleted 30 days after the last travel day).
- Duffel Technology Ltd. is named only for DUFFEL flight items; INTERNAL flights (Waylo's own) do not go to Duffel.
- Cancel rules: car 24h before pickup free, then no refund, none after handover, licence not approved in time = free cancel;
  INTERNAL flight 24h before departure free, none after online check-in; DUFFEL flight the airline's fare rules.
- Points: used points come back in proportion to the refund, points earned with the item are taken back.
- Car: the company takes a deposit at the desk and may deduct extra km, fuel, late return, damage or cleaning; each car item in the
  order documents shows deposit, km limit per day and the current extra km fee (GET /api/rentals/{id} `provider`).
- Cookies (round 2): only `waylo_lang` and `waylo_currency`, set after the visitor chooses, Max-Age 1 year, Path=/, SameSite=Lax.
- Cookies (round 1, superseded): the web sets no cookie of its own. It keeps the session, cart, recent searches, recent hotels, theme, plan and
  notification time in browser storage (localStorage, sessionStorage). No analytics or advertising code. Fonts are self hosted.
- Money: the customer pays Waylo through the payment institution, Waylo holds the item amount and releases it to the provider
  when the voucher is scanned, when the car company confirms the return, or the service time has passed (no show); refunds go back to the card through the institution.

## 3. Links and notices (6.2)
Footer (web), registration (information line, no box), licence form (one link line, lane ehliyet's form), flight, hotel and car
guest forms, app Hesap. The bus passenger box uses `BUS_PASSENGER_NOTICE_TEXT` (connected by lane otobus, 43999f48).

## 4. Before paying (6.3, 6.4)
- Box `LegalAcceptBox` (web `components/legal/LegalAcceptBox.tsx`, app `features/legal/LegalAcceptBox.tsx`), never preticked:
  "Ön bilgilendirme formunu ve mesafeli satış sözleşmesini okudum, onaylıyorum." with links to the order's own documents.
  Ticking stores the acceptance (POST below); the pay buttons stay disabled until it is stored. Single order: the owner, split: each
  payer for his own share (shareId).
- Order documents: web `/orders/{id}/sozlesme` (printable), app `order/{id}/sozlesme`; built by `orderContractSections` in the twin.
  Content: Waylo's role and seller per item, items, prices with taxes and fees, cancellation terms, no 14 day withdrawal for dated
  travel services, complaint ways. Link in the order confirmation mail.
- V34 `order_legal_acceptances` (package-booking): id, order_id, share_id (null for the whole order), user_id, document_version,
  channel WEB|APP, accepted_at. Unique (order_id, user_id, share_id, document_version). No row level security (orders is not covered).
- `POST /api/orders/{id}/legal-acceptance` {documentVersion, channel, shareId?} -> 200 with the stored row (idempotent). Owner, or
  the payer of the share. `GET /api/orders/{id}/legal-acceptance` -> the caller's rows.
- `waylo.legal.require-acceptance` (default false): when true, payment-service refuses `POST /api/payments/orders/{id}/intent`
  and package-booking refuses the share payment intent without a row: 422 `LEGAL_ACCEPTANCE_REQUIRED`. One env variable for both
  services: `WAYLO_LEGAL_REQUIRE_ACCEPTANCE`. When on and payment-service cannot reach the check: 503
  `LEGAL_ACCEPTANCE_UNAVAILABLE` "Onayınız şu anda doğrulanamadı, ödeme alınmadı. Lütfen tekrar deneyin." Off: fail-open, logged.

## 5. Seller box (6.5)
`SellerBox` per item in cart and order: provider, seller ("Waylo" as intermediary) and the licence number when the item has one,
otherwise "eklenecek". Never a sample value. Car items: company name and authorization number from the rental. Tour: agency
and TÜRSAB no. The app cart shows no seller box (the cart has no provider facts there), the order page does.

## 6. Questions for the lawyer
1. Hotel plus transport in one cart with one payment: package tour (6502 m.51, Paket Tur Sözleşmeleri Yönetmeliği) or separate
   contracts? Today every item has its own price, provider and cancellation rule. Not decided here.
2. Waylo's role per product: intermediary platform (6563 aracı hizmet sağlayıcı), travel agency (1618) or seller. The texts say
   "aracı" and leave the agency licence empty.
3. Waylo holds the customer's money until the service is used: does this need a payment institution set up (6493) or is the
   iyzico marketplace model enough?
4. Legal grounds per data group (m.5/2-c, ç, f) and the m.9 basis for Duffel (UK), Expo and Google transfers.
5. Flight service fee that is not refunded on customer cancellation: allowed and disclosed enough?
6. Is the acceptance record (box + stored version) enough as m.6 confirmation and is the order page plus mail link a durable
   medium under m.9?
7. Retention times for every data group ("[Süre belirlenecek]" in the texts).
8. Who invoices the flight service fee, which is Waylo's own income (not the airline's): Waylo's e-invoice/e-archive to the
   customer, and how it is shown beside the airline ticket in the order documents.
9. Package tour: may the agency keep the whole price when the customer cancels in the last days before the start, if the
   tour's cancel rule (the contract) says so (Yönetmelik m.16/2-3)?
10. Language (contract 9.4): the legal texts stay Turkish, English visitors see "This text is in Turkish. The Turkish text is
   binding." Is that enough for a foreign consumer?
