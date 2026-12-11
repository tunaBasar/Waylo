# UX fixes contract: the user's live feedback of 30.11 (items 1-6, 8, 9)

Status: written 2026-12-03. Source: PROMPT.md section 6, the user's list of 30.11 17:17-17:40. Every web screen
follows WEB-THEME-CONTRACT.md and the mockups in `~/.jcode/scratch/day/design/` (plan.md, v2/*.png); UI workers load
the `/frontend-design` skill first. New UI strings use the correct Turkish letters. Dates shown to people are
dd.MM.yyyy (or "1 Ara" style inside calendars), never ISO.

## 1. Hotel date range picker (web and mobile)

Today `plan/hotel/[id]/page.tsx` draws three cramped month grids with a price under every day; the mobile hotel screen
lists three months the same way.

- Web: a reusable calendar family in `frontend/src/components/calendar/`: `MonthGrid` (one month, Monday first,
  Turkish month and weekday names, keyboard: arrows move, Enter selects, Escape closes), `DateRangePicker` (two months
  side by side on desktop, one month with prev/next on phones, prev/next month buttons, range band between check-in
  and check-out, ends in primary) and `DateField` (single date: a button that looks like a field, calendar icon,
  dd.MM.yyyy, opens one MonthGrid in a popover; min and max dates). They take plain props and own no API calls.
- In the hotel range picker each bookable night shows its price as a small compact chip ("₺3,6B" style is not
  allowed; use "₺3.680" in mono, smaller than the day number); unbookable nights are disabled and struck through (not
  colour alone); the cheapest nights of the visible months get the Ege (tertiary) dot. The existing `clickDay` and
  range rules in lib/plan.ts stay the logic; only the drawing changes. A sticky summary bar: "3 gece · 01.12 - 04.12"
  plus the sum of the shown nightly prices as "₺11.040'den başlayan toplam" and the "Bu tarihleri seç" button.
- Mobile: the hotel screen's three-month list becomes the same pattern in React Native (one month at a time with
  prev/next, price chips, range band, sticky summary), from the existing calendar data.

## 2. Web home: only trips that matter

`(customer)/page.tsx` shows "Son Siparislerim" with any recent order, including an old CANCELLED one. The block
becomes "Yaklaşan yolculukların": only orders that are CONFIRMED (or PENDING with a valid hold, labelled "Ödeme
bekliyor") and whose first item starts today or later (Istanbul day), soonest first, at most 3, each with its dates and
item summary and a link to the order. No block at all when there is none. Cancelled, expired and past orders appear
only under /orders.

## 3. Hotel booking page: the planner continuation is the hero

`quotes/[id]/page.tsx`: "Devam: ulaşım" is a plain button next to "Rezervasyon yap". Following mockup `1-quote`:

- A prominent card first in the main column: "<Şehir>'e nasıl gideceksin?" with the three modes (Uçak, Otobüs, Araç
  kirala) as choices leading into the planner's transport step, and "Sadece otel" as the quiet way out. Drawn as the
  ticket stub of the mockup (primary, perforated edge), the only bold element on the page.
- The booking summary (hotel, room, dates, nights x price, total, "Rezervasyon yap", "Sepete ekle") moves to the side
  column on desktop and below the card on phones; its buttons are secondary next to the card.
- Every date on the page is dd.MM.yyyy (Giriş, Çıkış, the nightly price rows), money in the mono face.

## 4. Planner car step without the repeated question

`plan/car/page.tsx` asks again "Araç kiralamak ister misiniz? Evet / Hayır" after the user already chose "Araç kirala"
on the transport step. The page opens directly on the car search with the destination's branches and the stay dates
(pickup on check-in day, return on check-out day, default hours inside the branch's opening times) prefilled and
searched once on load. The way out is a quiet "Araç istemiyorum" link back to the planner. Deep links that reach the
page without a choice keep working (they land on the same search).

## 5. Forms that look clickable (licence, partner documents, wizard, searches)

- `frontend/src/components/FileDrop.tsx`: a dropzone tile ("Dosya seçin ya da buraya sürükleyin", PDF, JPG, PNG, en fazla
  10 MB) with a preview (image thumbnail, or a PDF icon with file name and size), replace and remove, keyboard
  reachable, errors under the tile. It wraps a hidden native input; callers keep their upload calls.
- Every native `<input type="file">` and `<input type="date">` in frontend/src is replaced by FileDrop and DateField
  (section 1): `profile/LicenceSection.tsx` (two tiles "Ön yüz" and "Arka yüz", two date fields), the partner car and
  bus documents pages, `partner/HotelPhotosPanel.tsx`, the customer search pages (bus, flights, vehicles, hotels,
  hotel page, home, plan/car), the partner pages (orders, automation, earnings, bus ScheduleSection) and the admin pages
  (bookings, flights, flight-schedules). Values and API calls do not change (yyyy-MM-dd strings stay the wire format).

## 6. Split bill after checkout

Found on 30.11: an order created from the cart got `hold_expires_at` 3 minutes after creation (the order takes the
earliest item hold, and the hotel hold had been running since the item went into the cart), so "Hesabı bölüştür" a few
minutes later failed with "Bu sipariş bölüşülemez. Ödemesi başlamamış bir sipariş olmalı" (ORDER_NOT_SPLITTABLE),
which names the wrong reason. Also the consent code for paying a friend's share reached the friend only by e-mail on
the web.

- package-booking-service: when an order is created from the cart (and any multi-item order), every item hold is
  extended to `now + 15 minutes` through the existing internal extend endpoints (SPLIT-BILL-CONTRACT 4) so the
  customer gets a full payment window; a hold that is already gone makes the checkout fail with 409
  `CART_ITEM_EXPIRED` naming the item, instead of creating an order that dies in seconds. Find first, with the code
  and a live run, which hold was short on 30.11 and confirm the fix covers it.
- `ORDER_NOT_SPLITTABLE` keeps its code and gains a reason in the error details: `HOLD_EXPIRED`, `NOT_AWAITING_PAYMENT`
  (paid, cancelled or expired), `PAYMENT_STARTED`, `WINDOW_PASSED`. Web and mobile show: "Bu siparişin ayırma süresi
  doldu. Sepetten yeniden sipariş oluştur.", "Ödenmiş ya da iptal edilmiş sipariş bölüşülemez.", "Ödemesi başlamış
  sipariş bölüşülemez.", "Bölüşme süresi geçti."
- Order screens (web /orders, mobile order detail): an unpaid, unsplit order shows the time left to pay ("Ödeme için
  12 dk"); after expiry "Hesabı bölüştür" is hidden and the reason is shown.
- Web gets the in-app notification list the mobile app already has (`GET /api/notifications/me`): a bell in the
  customer header with the unread count and a panel, so a consent code reaches a web user inside the app. The payer's
  screen says "Kod arkadaşının bildirimlerine ve e-postasına gönderildi. Kodu ondan iste."

## 8. Car rental: say why, offer what is possible

Tuna rented a car in Antalya 1-4 Dec; searching Antalya 1-8 Dec with the same account said "yok". car-rental-service
has no same-driver rule: offers are empty because every unit of the branch is blocked (or a vehicle lacks documents,
or no rate fits the driver's age). The customer must see the reason and the nearest possible dates.

- car-rental-service: `GET /api/car-offers/unavailable` with the same parameters as `/api/car-offers` returns, for
  every (category, transmission) of the branch's organization that has a rate and at least one sellable unit but no
  free unit for the requested times: `{category, transmission, exampleModel, seatCount, fuelType, dailyRate, currency,
  reason, freeFrom, freeUntil}`. `reason`: `FULLY_BOOKED` or `DRIVER_TOO_YOUNG` (with `minDriverAge`).
  `freeFrom/freeUntil`: the first stretch inside the requested period, at least one day long, in which one unit is
  free (with the same buffers `Availability.isFree` applies), else the first free stretch of the requested length
  within 30 days after the requested pickup, else null.
- Web (/vehicles and the planner car step) and mobile: when offers are empty, the unavailable list is shown as car
  cards with a note under each: "Bu tarihlerde dolu. 05.12 - 08.12 arası müsait." with a button that searches those
  dates, or "Sürücü yaşı en az 25 olmalı." When offers exist, the unavailable categories follow them under "Bu
  tarihlerde dolu olanlar". No plain "yok" page.

## 9. Bus network for the demo, and no dead end

bus_db has terminals only in İstanbul, Bolu and Ankara, so the planner's bus leg to Antalya says "bu şehre otobüs
seferi yok". Also three test terminals with code names (TA96d2a7, TB96d2a7, TC96d2a7) are left in bus_db.

- `scripts/seed-bus-network.py` (idempotent, uses the public partner and admin APIs like seed-bus-partner.py): the real
  main terminals of İstanbul (Esenler and Alibeyköy), Ankara (AŞTİ), İzmir, Antalya, Muğla (Bodrum and Fethiye),
  Nevşehir and Bursa; two or three bus companies with neutral invented names (no real brand names); daily schedules
  through the existing schedule generator with realistic durations (for example İstanbul-Antalya about 11 h overnight,
  Ankara-Antalya about 8 h, İzmir-Antalya about 7 h 30, İstanbul-Ankara about 6 h), several departures a day including
  night trips, fares in a realistic 2026 range per route, documents uploaded and approved as the BUS contract requires.
  It prints what it created and can be run again without duplicates.
- The planner's bus step and web /bus: when there is no trip, the same screen offers the other modes for the same
  route and dates ("Bu tarihte otobüs yok. Uçak ya da araç kiralama seçeneklerine bak.") with working links.
- test-bus teardown removes its own terminals; the three leftovers are removed once through that teardown path.

## 10. Tests and done

Workers write unit tests for new logic (calendar helpers, FileDrop state, home filter, quote page helpers, car
unavailable windows, split reasons, checkout hold refresh) and never run them. The architect runs the suites,
Playwright, live scripts (test-car-order, test-car-rental, test-bus, live_split, test-package-order) and a browser walk
per item, in light and dark.

## 11. The destination survives sign-up and e-mail verification (added 07.12 12:35)

Today a guest who opens a flight offer, a hotel quote or the business wizard is sent to `/login?next=...`, the link to
"Kayıt Ol" keeps `next`, but after registering the trail ends: `/verify-email-sent` links to a bare `/login`, the
verification page sends to `/login?message=...` (`verifiedLoginPath()`), so after the first login the new customer
lands on the home page and must find the offer again. Booking and Obilet return a new member to where they were.

- On a successful registration with a safe `next` (KeepNextLink.safeNext), keep it in localStorage as the pending
  destination `{path, savedAt}` (one entry, overwritten by a newer registration). It expires after 24 hours and is
  cleared once used or on logout. The verification link may open in a new tab of the same browser, so sessionStorage
  is not enough; another browser simply falls back to today's behaviour.
- `/register` -> `/verify-email-sent?next=...` keeps `next` in the URL as well; its "Giriş yap" link carries it.
- `/verify` success: `verifiedLoginPath(next)` adds `&next=` from the URL or the pending destination.
- `/login`: after a successful login without a `next` parameter, a pending destination that is not expired wins over
  the default landing; it is then cleared. An explicit `next` parameter always wins.
- Pure helpers (save, read with expiry, clear, safe path) in a lib file with node tests; no backend change.
- Mobile is not part of this item (its login gate keeps the return path in app state already).

## 12. Car rental words are the same everywhere (added 07.12 13:00)

Turkish car rental sellers say "Alış" (pickup) and "Teslim" (return). The mobile cars tab and the planner car step use
them; web `/vehicles` said "Gidiş şubesi", "Dönüş şubesi", "Gidiş tarihi", "Gidiş saati", "Dönüş tarihi", "Dönüş
saati" (flight words) and showed "Dönüş tarihi giden tarihinden sonra olamalı." (typo). Web `/vehicles` now uses
"Alış şubesi", "Teslim şubesi", "Alış tarihi", "Alış saati", "Teslim tarihi", "Teslim saati", and the planner and
`/vehicles` share one error text: "Teslim zamanı alış zamanından sonra olmalı." The e2e specs that pick the car dates
follow the new labels.

## 13. E-mails and notifications speak correct Turkish in the Waylo colours (added 07.12 14:05)

The verification, password reset, welcome and e-mail change mails (notification-service templates) and their
subjects were ASCII Turkish ("Hesabiniz icin", "Sifre Sifirlama", "Hos Geldiniz", "kayit oldugunuz icin
tesekkurler", placeholder "Kullanici") in the old purple Material colours; the booking notifications said "Sayin
musterimiz, ... numarali rezervasyonunuz basariyla olusturuldu.". These are the first texts a new customer reads.

- Every customer-facing text of notification-service (the four HTML templates, the mail subjects in
  EmailServiceImpl, the BookingEventListener texts and any other user-facing string a grep finds) uses correct
  Turkish letters and the same tone as the app ("Merhaba Deniz,", "E-posta adresini doğrula", "Bu bağlantı 24 saat
  geçerli."). Log lines stay as they are.
- The templates use the Anadolu Editoryal light colours of the web (WEB-THEME-CONTRACT): page #faf7f2, card #ffffff
  with border #d9c9be, text #241916, secondary text #57423d, header and button #973319 with white text; inline styles
  only (mail clients), no web fonts required (Georgia/serif headings, system sans body).
- Tests that assert the old texts follow; a template test renders each mail and finds no ASCII-folded word.

## 14. API messages a customer can read are correct Turkish (added 07.12 14:10)

Some backend messages reach the screen as they are (the web shows `message` for codes it does not map): auth-service
said "E-posta adresiniz dogrulanmamis. Lutfen e-postanizdaki linke tiklayin.", "Cok fazla hatali giris. Lutfen
daha sonra tekrar deneyin.", "Gecersiz dogrulama linki", "Gecersiz sifirlama linki", "Kullanici bulunamadi", "Giris
basarili", "Cikis yapildi", "E-posta adresiniz guncellendi..."; crm-service price alerts said "Yolcu sayisi 1 ile 9
arasinda olmali.", "Otobus alarmlari tek yolcu icindir.", "travelDate gecersiz (YYYY-MM-DD).". Every human-readable
API message of every service (exception messages, ApiResponse messages, validation messages) uses correct Turkish
letters; error codes, log lines and identifiers do not change. Tests that assert the old texts follow.

## 15. Empty and loading states of "Seyahatlerim" (added 07.12 15:00)

Web /orders showed "Sipariş bulunamadı" (it reads like an error, and it can flash while the orders are loading) and
nothing to do next. Booking and Obilet show a friendly empty state with a way back to search.
- While the first load runs: "Siparişler yükleniyor..." (role status), not the empty text.
- With no orders: a card "Henüz siparişin yok." with the line "Otel, uçuş, araç ya da otobüs seçtiğinde
  siparişlerin burada görünür." and a primary link "Tatil planla" (to the planner, "/") plus a secondary "Otel ara"
  (/hotels); theme tokens, both themes.
- The mobile tab already says "Henüz siparişiniz yok."; it gets the same two actions under the text.

## 16. Every car branch shows its company, one default driver age (added 07.12 15:20)

The demo car branches carry their company brand in the name ("Pusula İstanbul Havalimanı (IST)"), except the three
legacy branches of "Waylo Filo Kiralama" ("İstanbul Havalimanı", "Sabiha Gökçen Havalimanı", "Antalya Havalimanı").
In the mobile city list a customer saw "İstanbul Havalimanı · İstanbul" next to Pusula's branch and could not tell
the company.
- They are named "Waylo Filo İstanbul Havalimanı (IST)", "Waylo Filo Sabiha Gökçen Havalimanı (SAW)", "Waylo Filo
  Antalya Havalimanı (AYT)" by `seed-car-partner.py` and, on an existing database, by `fix-demo-names.py`
  (idempotent, the addresses stay "<havalimanı> Gelen Yolcu Salonu", never the brand).
- The default driver age is 25 on web and mobile (mobile cars tab and planner car step said 30). Every demo rate
  accepts 25 (minimum ages are 21, 23 and 25), and the age does not change the price.

## 17. One star filter on web /hotels (added 07.12 15:45)

The search form of web /hotels still has the select "Yıldız (minimum)" (Tümü, 3+, 4+, 5; a server filter with the URL
key `minStars`) although section 28 of SEARCH-DISCOVERY put star chips with counts into the bar under the form; a
customer sees two star filters that disagree (a 4+ select with the 3 chip still offered). Booking keeps one.
- The select and its state go; the form keeps Şehir, Giriş, Çıkış, Oda, Yetişkin, Çocuk and Ara in a tidy grid
  (Şehir two columns wide on large screens, the second row Oda, Yetişkin, Çocuk, Ara), both themes.
- The page no longer sends `minStars`; an old link with `minStars` means the defaults (as section 28 says for old
  links) and the key is dropped from the URL the page writes. `hotelStayApi.search` may keep its optional parameter.
- The star chips of section 28 stay the only star filter.
- The Material Symbols icons of the page get aria-hidden: the search button was named "search Ara" for screen readers
  (the icon's ligature text), now "Ara".
