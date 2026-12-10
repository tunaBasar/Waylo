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
