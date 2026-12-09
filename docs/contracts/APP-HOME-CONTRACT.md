# APP-HOME-CONTRACT (D101, 09.12.2026)

The user tested the app on the phone after commit I (562906b) and compared it with obilet, Ucuzabilet, Enuygun and
Biletinial. Three bugs and one look problem. This contract fixes all four. TRIP-FLOW-CONTRACT stays in force.

## 1. What the rival home screens share (Google Play and App Store screenshots, 09.12)

- A light surface (white cards on a white or very light grey background) and ONE saturated brand colour, used for a
  header band behind the logo, the active product tab and the main button. obilet red, Enuygun green, Ucuzabilet blue,
  Biletinial yellow.
- One clean sans-serif family for everything. Times and prices are bold and large; small grey labels sit above the
  values ("Gidiş Tarihi", "Nereden").
- The first thing on screen is a product switcher (Uçak · Otel · Otobüs · Araç · Transfer, icon + label) and directly
  under it a concrete search form in a white card: field rows with an icon, a small label and the value; a swap button
  between Nereden and Nereye; quick choices such as "Bugün / Yarın" and "Dönüş ekle"; one full-width search button.
- Below the form: deals with photos and prices (Enuygun "Yurt İçi Fırsat Uçuşları", Ucuzabilet campaigns).
- A plain docked bottom bar (Ana Sayfa, Kampanyalar, Seyahatlerim, Profil) that is there on every top-level screen.
- One card per flight and one card per room; fare or rate options are chosen inside the card.

Waylo today: dark navy surface (the phone is in dark mode) or cream with brick red, serif body text, a questionnaire
with seven chips instead of a search form, product boxes at the bottom, no deals, a floating pill bar that disappears in
the cart and after the purchase.

## 2. Lists

### 2.1 One card per flight (web and mobile)

`GET /api/flight-offers` returns one offer per cabin (ECONOMY and BUSINESS of WD7353 are two offers). Every flight list
groups the offers client-side:
- Group key: `supplier + flightNumber + departureTime + arrivalTime` (Duffel offers with the same key and different
  fare brands fall into the same group).
- The card shows airline, flight number, times, duration and stops, baggage when known, and the cheapest price of the
  group per person with "'den" when the group has more than one option ("₺1.800'den"). "Son N koltuk" only when the
  cheapest option has 1..9 seats left.
- Options: when the group has more than one offer, tapping the card opens the options inside the card (or a bottom
  sheet on mobile): one row per offer, cheapest first: cabin label ("Ekonomi", "Business", plus the fare brand name if
  the offer has one), the main difference when known (bagaj, iade), the price per person and a "Seç" button that
  continues exactly like a tap on the old single-offer card (same offerId, same next screen). A group with one offer
  keeps the old behaviour (tap continues).
- Sorting and filters work on groups, using the cheapest option of the group. Price filters keep a group when any
  option passes.
- Lists: mobile `(tabs)/flights.tsx`, `plan/transport.tsx`; web `(customer)/flights/page.tsx`,
  `(customer)/plan/transport/page.tsx`. Bus lists are not grouped (one offer per trip already).

### 2.2 One card per room type (web and mobile)

`GET /api/hotels/{id}/availability` returns one offer per room type and rate plan (Deniz manzaralı oda FLEX_HB and
NONREF_HB). Every room list groups by `roomTypeId`:
- The card shows the room name and capacity ("En fazla 2 yetişkin, 1 çocuk") once, then one row per rate plan, cheapest
  first: meal plan in plain Turkish (Sadece oda, Oda kahvaltı, Yarım pansiyon, Tam pansiyon, Her şey dahil), the
  cancellation line ("5 gün öncesine kadar ücretsiz iptal" in the success colour with a check icon, or "İade edilmez"
  muted), the stay total and the nightly price, and a "Seç" button that continues exactly like the old per-offer card.
- Cards are sorted by their cheapest rate.
- Screens: mobile `hotel/[id].tsx`, `plan/hotel/[id].tsx`; web `(customer)/hotels/[id]/page.tsx`,
  `(customer)/plan/hotel/[id]/page.tsx`.

## 3. After the purchase (mobile)

Today `cart.tsx` and `quote/[id].tsx` call `router.replace('/order/<id>')`; the order screen is a root stack screen,
so the bottom bar is gone and back leads into the finished plan flow.
- The orders tab gets its own stack: `(tabs)/orders/_layout.tsx` (Stack), `(tabs)/orders/index.tsx` (today's list),
  `(tabs)/orders/[id].tsx` (today's `order/[id]` screen). The bottom bar stays visible on the order detail.
- The cart becomes a hidden tab route `(tabs)/cart.tsx`, so the bar stays visible in the cart and "Sepet" is shown as
  active there. Login rules stay as they are (guest -> login with return path).
- `/order/[id]` and `/cart` stay as thin redirects for deep links and notifications.
- After a successful checkout (cart, direct hotel booking on the offer screen, `odeme/sonuc`): close the plan flow
  (`router.dismissAll()` when possible), switch to the orders tab and open `/orders/<id>?yeni=1`.
- With `yeni=1` the order screen starts with a success block: check icon, "Siparişiniz onaylandı", the order summary
  line, and two buttons: "Ana sayfaya dön" (-> planner home) and "Siparişlerim" (-> orders list). QR codes follow as
  today. Back (header and Android hardware back) goes to the orders list, never into the plan flow.

## 4. Home screen and search screens (mobile)

- Header band in the brand colour: white "Waylo" wordmark, a line "Merhaba, <ad>" when logged in or "Seyahatinizi
  planlayın" for guests, a bell button to `/notifications`. The settings gear leaves the home screen (settings stay
  under Hesap).
- Product tabs in a white card that overlaps the band: **Tatil · Uçak · Otel · Otobüs · Araç** (icon + label, active =
  filled brand pill, 44 pt targets). The same header (shared component, e.g. `components/SearchHeader.tsx`) sits on
  top of `(tabs)/plan`, `(tabs)/flights`, `(tabs)/hotels`, `(tabs)/bus`, `(tabs)/cars`; switching tabs replaces the
  route without a push animation, so it feels like one screen. `PlanModeLinks` boxes are removed from the home.
- Tatil form (the planner logic stays: city, adults, date window, budget, then the hotel list):
  - field rows with icon, small label and value: "Nereye" (city, opens the full-screen place search), "Ne zaman"
    (value e.g. "Önümüzdeki 30 gün", opens a bottom sheet with the window choices), "Kişi" (stepper in the row),
    "Gecelik bütçe" (value "Fark etmez", opens a bottom sheet with the budget choices);
  - one full-width primary button "Tatil planla"; under it one muted line "Otel, ulaşım ve araç tek sepette".
- Below the form: "Popüler tatil şehirleri", 4 cards (Antalya, Muğla/Bodrum, İzmir, Nevşehir/Kapadokya or the
  cities with the most hotels in the catalogue) with a photo of a hotel in the city and "Gecelik ₺X'den" (cheapest
  hotel in the next 30 days from the same API the planner list uses, loaded once per app session, hidden on error).
  A tap fills the Tatil form with the city and runs the search.
- The other four forms get the same card and field-row look; flights and bus get a swap button between Nereden and
  Nereye; the bus date row gets "Bugün" and "Yarın" quick choices. No other behaviour changes.

## 5. Visual system (mobile)

- Default theme: **light**. An explicit choice in Hesap > Görünüm still wins (stored 'dark' stays dark); nothing
  stored means light, not the device setting.
- Light palette: background #F4F5F7, cards #FFFFFF with a hairline, text #1B1F24, muted text #5B6470, brand primary
  **#C2410C** (white text 5.2:1) used for the header band, the active product tab, primary buttons and links;
  success green for free cancellation. Dark palette stays (amber on navy).
- Fonts: **Fira Sans** (`@expo-google-fonts/fira-sans`, already a dependency) for every role in both themes: 400 body,
  500/600 labels, 700 titles and prices, 800 display. Times and prices tabular where the digits line up in columns.
  Serif faces leave the app; keep the old font packages installed until a later cleanup. Plus Jakarta Sans was tried
  first and dropped: its word space is 0.17 em (Fira Sans 0.24-0.27 em, Roboto about 0.25 em), so Turkish labels at
  13-14 px read as one word ("Nezaman", "Girişyap").
- Bottom bar: docked, flat, full width, in both themes; icon + label; the active item in the brand colour. Not
  floating.
- Every pressable keeps the visible pressed state from TRIP-FLOW-CONTRACT.

## 6. Out of scope now

Web look (the web keeps its current theme; only 2.1 and 2.2 change there), backend changes, new API endpoints,
real campaign content.
