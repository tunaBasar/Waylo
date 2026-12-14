# PHOTO-LED-DESIGN-CONTRACT (D103, 10.12.2026)

User decision D103: the app takes the photo-led travel-app look of the user's references (a "Wanderly" planner mockup and
three Pinterest pins), in **teal**: the user picked the top row of the mockup ("direkt üstteki"). Reference screens:
`docs/design/d103/teal-ana-sayfa.png`, `teal-otel-detayi.png`, `teal-seyahat-plani.png` (drawn with Waylo's real data and
licensed Wikimedia Commons photos). This contract replaces the visual system of APP-HOME-CONTRACT 5 (orange ticket-app
look) and the colours of WEB-D101-CONTRACT 1.1. Lists, flows and texts of D100/D101 stay unless a section below says so.

## 1. Visual system (mobile first; the web follows in the same tokens)

1.1 Light palette: primary `#0F766E` (white text 5.5:1), hover/pressed `#115E59` / `#134E4A`, primary-container
`#CCFBF1` with on-primary-container `#134E4A`; background `#F4F5F7`, cards `#FFFFFF`, text `#1B1F24`, muted `#5B6470`;
success, warning and error as today. Dark palette: primary `#2DD4BF` on the existing navy surfaces, on-primary `#042F2E`.
1.2 Type: Fira Sans for every role, as D101 (400 body, 500/600 labels, 700 titles and prices, 800 hero).
1.3 Shape: cards 20 px radius with a soft shadow (0 8px 24px rgba(0,0,0,.08)); photo cards put text on a dark scrim
(AA contrast); 8/16/24 spacing grid; 44 pt targets; every pressable keeps the TRIP-FLOW pressed state.
1.4 Photos: only real, licensed photos (partner uploads approved by an admin; demo data from Commons with credits, D45).
Every photo surface shows its credit (a small line or an info button). No AI-generated imagery, no stock 3D art, no fake
promotions: a promo card appears only for a real active campaign.

## 2. Screens (mobile)

2.1 Ana Sayfa (`teal-ana-sayfa.png`): a hero photo band (scrim) with "Merhaba, <ad>" and "Nereye gitmek istersiniz?"
(guests: "Seyahatinizi planlayın"); a search field overlapping the band that opens the full-screen place search and starts
the Tatil flow; five round product buttons Tatil, Uçak, Otel, Otobüs, Araç (they replace the D101 tab card and open the
same forms); an "Öne çıkan" photo card (a city from the catalogue with bookable hotels, "Gecelik ₺X'den"; tap = Tatil flow
with that city); a promo card only for a real campaign; "Popüler tatil şehirleri" as horizontal photo cards with rating and
"Gecelik ₺X'den" (same data as today). Bottom bar: Ana Sayfa, Keşfet (hotel discovery list), Seyahatlerim (orders and the
current plan), Favoriler, Hesap; the cart is an icon with a count badge on the hero and the plan screen.
2.2 Otel detayı (`teal-otel-detayi.png`): a full-bleed hero photo with back, share and favourite buttons, name, town, a
rating chip from real reviews ("9,1 Harika · 642 yorum"), up to three fact tiles from real data only (meal plan, free
cancellation date, distance to the sea when known; unknown facts are left out), a photo strip with "+N", the D101 room
cards, a sticky bottom bar "Gecelik ₺X'den · Tarih seçin".
2.3 Seyahat planı (`teal-seyahat-plani.png`, new): built from the cart's plan items, no backend change: a header photo card
("Antalya tatili · 20-22 Aralık · 2 kişi · 3 gün"), tabs Plan, Otel, Ulaşım, Bütçe, and a day-by-day timeline sorted by
time (flight with airline, number and duration from `when`; car pickup and return with place and time; hotel check-in and
check-out; bus legs). A day without items says "Serbest gün". Bottom: total for the party and "Sepete git". A pure
timeline builder (cart items -> days -> rows) with jest tests.

## 3. Order of work

P1 tokens, the home screen and the bottom bar; P2 the hotel detail; P3 the trip plan timeline; P4 the web takes the same
tokens and the home pattern (WEB-D101-CONTRACT phase 2). Each phase: tsc, jest on the changed area, the emulator walks
(emu_d101 purchase flow updated to the new home), screenshots compared with the reference PNGs, the user's phone test.

## 4. Open for the user

The "Keşfet" map of the reference needs a map provider and key (decision, cost); until then Keşfet is the photo list.

## 5. Settled during the build (10.12.2026 16:55, architect)

5.1 Ratings use Waylo's 5-point review scale, not the reference's 10-point "9,1": "4,6 Harika · 642 yorum" (Harika from
4,5, Çok iyi from 4, İyi from 3,5; below that only the score and the count). City cards show no rating: there is no real
per-city rating (2.1 "with rating" is dropped).
5.2 The free-cancellation tile follows the rate behind "Gecelik ₺X'den": if it is free to cancel, "Ücretsiz iptal ·
18 Aralık'a kadar"; otherwise, if any rate is, "Ücretsiz iptal seçeneği"; otherwise no tile. The planner's hotel step
(`plan/hotel/[id].tsx`) gets the same hero, chip, tiles and photo strip and keeps its calendar flow.
5.3 Trip plan: the total equals what the cart charges before points and promo codes, so it includes the flight service
fee (the cart's own helper, "Hizmet bedeli dahil", its own line in Bütçe). Car rows say "Araç alış" / "Araç teslim"
(UX-FIXES 12). Flight rows show the flight number without the airline (cart items do not store it). Entry points: "Seyahat
planını görün" in the cart and a "Seyahat planınız" card on Seyahatlerim, both only for a hotel stay plus a flight, bus
or car.
5.4 Favoriler is a real tab (`app/(tabs)/favourites.tsx`, URL `/favourites` unchanged); the other tab routes stay but are
hidden from the bar.
5.5 Tokens: white text on photos (`color.onPhoto`) sits on `color.photoScrim` (light rgba(4,20,24,.72), dark
rgba(4,10,16,.78)) or `scrim.strong`, both AA; `scrim.soft` only under decorative bands; `theme.shadow` is the card shadow
of 1.3.
5.6 No promo card yet: no API returns an active campaign.

## 6. P4 web (10.12.2026 17:33, user after the phone test: "şimdi websitesini de bunun gibi yapın")

The customer web takes the D103 look of the app. Partner and admin keep `SurfaceShell` (tokens only). No URL changes,
no backend change, texts and flows as today unless named here. Desktop is designed at 1440 px (content max 1200 px,
centred), phones at 390 px.

6.1 Shell (`(customer)/layout.tsx`): the left sidebar goes. Desktop (from 1024 px): a white 64 px top header with the
teal "Waylo" wordmark (link to /), product links Tatil · Uçak · Otel · Otobüs · Araç (/plan, /flights, /hotels, /bus,
/vehicles), and on the right Seyahatlerim (/orders), Favoriler (/favourites), the cart icon with a count badge (/cart),
the notification bell (signed in) and the account menu "Hesap" (Profil, Kiralamalarım, Arkadaşlarım, Bölüşme davetleri,
Fiyat alarmlarım, Destek, Ayarlar, İşletme Paneli for members, Çıkış yap) or "Giriş yap" for guests. Below 1024 px: a
compact header (wordmark, cart badge, bell) and a fixed bottom bar like the app: Ana Sayfa, Keşfet (/hotels),
Seyahatlerim, Favoriler, Hesap (/profile), active item highlighted, page padding so nothing hides behind it. Footer as
today. Menus: keyboard (Enter/Space open, arrows, Escape closes, focus returns), `aria-current` on the active link.
6.2 Home (`(customer)/page.tsx`): a full-width hero photo band (a real city cover with its credit; the app's
`pickHero`) with "Merhaba, <ad>" (guests "Seyahatinizi planlayın") and "Nereye gitmek istersiniz?" on `photo-scrim`; a
search card overlapping the band's lower edge with product tabs Tatil · Uçak · Otel · Otobüs · Araç (Tatil = today's
plan form, Uçak/Otel/Araç = today's forms, Otobüs = the /bus search); an "Öne çıkan" photo card (`pickFeatured`,
"Gecelik ₺X'den", click = Tatil with that city); "Popüler tatil şehirleri" photo cards (4 columns on desktop, a
horizontal scroller on phones) from the same discover data as the app (`POPULAR_CITIES`, cheapest nightly price, cover
and credit). Upcoming trips and recently viewed hotels stay below. No promo card, no city rating.
6.3 Hotels (`(customer)/hotels/[id]/page.tsx`, `hotels/page.tsx`): desktop detail = a photo mosaic (one large and up to
four small photos, "+N" on the last, click opens a lightbox: arrows, Escape, focus trap, credits shown), phones = the
app's full-bleed hero with back, share and favourite; then name, town, the 5-point rating chip (5.1), up to three fact
tiles (5.2), the rooms; desktop a sticky right booking card "Gecelik ₺X'den · Tarih seçin" with the date picker,
phones a sticky bottom bar. Pure helpers ported from `mobile/src/features/hotel/detail.ts` to
`frontend/src/lib/hotel-detail.ts` with node:test. List cards: photo-led (photo with credit, rating chip, "Gecelik
₺X'den"), same data and filters.
6.4 Trip plan (`(customer)/plan/trip/page.tsx`, new): the app's /plan/trip on the web: header photo card, tabs Plan,
Otel, Ulaşım, Bütçe, the day-by-day timeline, total with "Hizmet bedeli dahil", "Sepete git"; desktop puts a sticky
summary card (dates, party, total, "Sepete git") right of the timeline. Builder ported from
`mobile/src/features/plan/timeline.ts` to `frontend/src/lib/trip-timeline.ts` with node:test (the app's cases). Entries:
"Seyahat planını görün" in the cart and a "Seyahat planınız" card on /orders, only for a hotel plus a flight, bus or
car.
6.5 Tokens (globals.css, in place): `bg-photo-scrim` (light rgb(4 20 24/.72), dark rgb(4 10 16/.78)) under every white
text on a photo, `text-on-photo`, `bg-scrim-soft` only under decorative edges, `rounded-photo` (20 px) and `shadow-card`
for photo cards; other cards keep the hairline (WEB-D101 1.5). Every photo shows its credit (`CoverCredit` or a small
line on the scrim).
6.6 Done when: tsc and eslint 0 on the changed files, node:test for the new libs, `scripts/check-icon-a11y.py` 0;
screenshots at 1440 and 390 px in light and dark of home, hotels, a hotel, cart, /plan/trip and orders compared with
`docs/design/d103`; Playwright 01, 15, 18, 19 and `walk_trip_web.mjs` pass (specs that clicked the old sidebar follow the
new header in the same lane).

## 7. P5 mobile: Keşfet, Favoriler, Hesap (11.12.2026, architect after the emulator walk)

The 11.12 emulator walk showed three tabs still in the D101 look next to the photo-led home. Same rules as sections 1
and 5; no URL, data or flow changes.
7.1 Keşfet (`(tabs)/hotels.tsx`): no D101 band with the product tab card (the home has the product buttons). A compact
header ("Keşfet", the cart icon with its badge) and one search card: city field (full-screen place search), dates,
guests, "Otelleri göster". "Son baktığınız oteller" stays as small photo cards. "Satıştaki oteller" uses full photo
cards like the planner results (photo with credit, 5-point rating chip when reviews exist, stars, name, town,
"Gecelik ₺X'den"), heart on the photo. Same data, filters, sort and paging; loading shows skeleton cards, not a blank card.
7.2 Favoriler (`(tabs)/favourites.tsx`): the same photo cards; empty state "Henüz favori oteliniz yok." with a short
hint and a button "Otelleri keşfedin" (opens Keşfet).
7.3 Hesap (`(tabs)/profile.tsx`): the account hub first, like the web /profile: a header card (name, e-mail, verified
chip), then the existing rows (Ehliyetim, Favorilerim, Fiyat alarmlarım, yorumlar, Arkadaşlarım, Bölüşme davetleri,
Bildirimler, Destek taleplerim, Yardım, Ayarlar), then "Kişisel bilgiler" and "Şifre değiştir" as collapsible sections
(closed by default, same forms), "Çıkış yap" last.
7.4 Checks: jest for any pure helper; the bar stays visible on all three; dark mode; `emu_d103.sh` stays green (it waits
for "Favori" on Favoriler and "Hesab|Profil|Çıkış" on Hesap).

## 8. P6 web panels: partner, işletme başvurusu, admin (14.12.2026, D109)

The panels take the customer site's D103 look. Same rules as sections 1, 5 and 6. Nothing changes in URLs, permissions
(`lib/partner-permissions.ts`), guards (`SurfaceGuard`), API calls, flows or texts, except wrong Turkish letters met on
the way ("oldugunuz", "ayrilmak") and "sen" voice. Desktop at 1440 px, phones at 390 px, light and dark.

8.1 Shell (`components/SurfaceShell.tsx`, same props plus an optional `group` on `NavItem`; partner and admin layouts
pass their existing lists). Desktop (from 1024 px): a white 64 px top header like 6.1 (teal "Waylo" wordmark, the
surface name "İşletme Paneli" or "Yönetim", the partner `headerExtra` organisation switcher in the header, on the right
"Müşteri sitesi" (/) and the account menu: name, e-mail, Çıkış yap; guests Giriş yap / Kayıt ol). Under it a 248 px
left rail with the links grouped under small headings, active link a teal tonal pill with `aria-current="page"`, the
rail scrolls on its own. Groups: admin "Genel" (Genel Bakış), "Operasyon" (Siparişler, Ödemeler, Check-in, Destek,
Bildirimler, Değerlendirmeler), "İşletmeler ve belgeler" (İşletmeler, Otel Yayınları, Otel belgeleri, Araçlar, Araç
Belgeleri, Ehliyetler, Otobüs Belgeleri, Otobüs Durakları, Acente bilgileri), "Uçuş" (Uçuşlar, Uçuş Planları,
Havalimanları, Koltuklar, Tedarikçi Bakiyesi, Uçuş hizmet bedeli), "Finans" (Ödemeler (payout), Vergi oranları,
Stopaj raporu, Kampanyalar), "Kullanıcılar" (Kullanıcılar, Müşteriler); partner: the organisation's product links
first (otel, otobüs or araç lists as today), then "Satış" (Siparişler, QR Okut), "Finans" (Kazançlar), "Ekip ve
destek" (Ekip, Destek, Yorumlar), "Hesap" (İşletmeler, İşletme başvurusu, Müşteri sayfası); a group with no visible
link is not shown. Below 1024 px: a compact header (wordmark, surface name, menu button) and the same grouped links in
a left drawer (scrim, focus trap, Escape and the scrim close it, focus returns to the button, closes on navigation);
the bottom tab bar goes. Content max 1280 px, padding 16 px on phones, 32 px on desktop.
8.2 Shared components in `components/panel/` (the partner `components/partner/ui.tsx` helpers re-export or move
there, call sites keep working): `PageHeader` (title, subtitle, actions on the right, an optional back link for
nested pages), `Section` (card with title, optional actions, hairline like WEB-D101 1.5), `StatCard` (label, value
with tabular numbers, optional hint; only values the page already loads), `DataTable` (a table from 768 px, stacked
cards below with the same fields, sticky header, empty slot, row actions at least 44 px), `StatusChip` (status to tone
and text, never colour only), `EmptyState` (icon, one sentence, one action), `Toolbar` (search and filters in one
row, wrapping on phones). Pressed, hover and focus states on every pressable; skeletons for loading lists.
8.3 Pages: every partner, admin and işletme başvurusu page uses `PageHeader` plus sections, lists use `DataTable`
and `StatusChip`, forms keep their fields and validation in sections with the action bar at the end. Partner home
(`partner/page.tsx`, "İşletmeler"): organisation cards; a hotel card shows the hotel's own approved cover photo with its
credit (no approved photo: a plain teal band, no stock photo). Admin home ("Platform genel bakış"): its numbers as
`StatCard`s, its lists as sections. `isletme/page.tsx` (public landing) keeps its content and takes the photo tokens
only. No new data, no invented numbers, no promo or chart that the API does not feed.
8.4 Done when: tsc 0, eslint 0 on the changed files, node:test for any pure helper (nav grouping),
`scripts/check-icon-a11y.py` 0; screenshots at 1440 and 390 px, light and dark, of partner home, partner orders,
calendar, earnings, room types, admin home, admin payouts, admin hotel publications, işletme başvurusu; Playwright
03, 04, 05, 06, 07, 10, 11, 13, 14, 16 pass (specs that clicked old nav links follow the new rail or drawer in the
same lane).
