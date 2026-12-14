# HOTEL-MAP-CONTRACT (D111, 14.12.2026)

The user left the place of the map to UI/UX judgement. A map answers two questions, so it sits where the customer
chooses a hotel: "where is this hotel?" on the hotel page, "which hotels are near where I want to be?" on the hotel
results. There is no map tab and no backend change: `HotelResponse` (GET /api/hotels/{id}, lists) and
`HotelSearchItem` (dated search) already carry `latitude` and `longitude`.

## 1. Data
- The app's `Hotel` type (`mobile/src/api/types.ts`) adds `latitude?: number | null` and `longitude?: number | null`
  (the web type has them).
- A hotel can be pinned when both are finite numbers in range (latitude -90..90, longitude -180..180) and not both 0.
  Others stay in the list and get no map.
- Nothing invented: no points of interest, no distances, no "denize yakın" labels.

## 2. Providers (no paid keys)
- App: `react-native-maps` (`npx expo install react-native-maps`, SDK 58 bundles 1.29.11), default provider: Google
  Maps on Android, Apple Maps on iOS. No map ID (native SDK map loads stay free). Expo Go needs no key; a store build
  needs `android.config.googleMaps.apiKey` (BLOCKERS_FOR_HUMAN line). The provider logo and legal link stay visible.
- Web: `maplibre-gl` with OpenFreeMap tiles, style `https://tiles.openfreemap.org/styles/positron` (light) and
  `https://tiles.openfreemap.org/styles/dark` (dark). No key. The attribution control stays visible. The library is
  loaded only where a map renders (client component, dynamic import, `ssr: false`), with its CSS.
- "Haritada açın" leaves the app for the phone's maps app or Google Maps; these links need no key:
  iOS `https://maps.apple.com/?ll=<lat>,<lon>&q=<name>`, Android `geo:<lat>,<lon>?q=<lat>,<lon>(<name>)`, fallback
  and web `https://www.google.com/maps/search/?api=1&query=<lat>,<lon>` (web: new tab, `rel="noopener"`).

## 3. Hotel page (app `src/app/hotel/[id].tsx`, web `(customer)/hotels/[id]/page.tsx`)
- The town line under the name ("adres · şehir") gets a trailing "Haritada göster" for a pinnable hotel. It scrolls
  to the "Konum" section (web: anchor `#konum`, smooth unless reduced motion).
- "Konum" section after the rooms: a map preview with one teal pin at the hotel, street-level zoom (about 15),
  rounded like the photo cards (app 16:9 full width, web 21:9 on desktop and 16:9 on phones), not draggable (app:
  scroll, zoom, rotate and pitch off, Android `liteMode`; web: `interactive: false`). Under it the address and the
  button "Haritada açın". Tapping the preview does the same as the button.
- Not pinnable: no section and no link; the address line stays as today.
- Accessibility: the preview is one button with the label "Otelin konumu: <adres>, <şehir>. Haritada açın";
  targets at least 44 dp / 44 px.

## 4. Hotel results (app Keşfet results in `(tabs)/hotels.tsx`, web `/hotels`)
- A segmented switch "Liste | Harita" above the results when at least one result can be pinned. Default Liste.
- Harita on phones (app and web below 1024 px): the map fills the results area; price pins; the map fits all pins
  (padding 48); tapping a pin selects it and shows a bottom card: cover photo with its credit, name, 5-point rating
  chip when there are reviews, town, "Gecelik ₺X'den" (dated search), "Oteli görün" (opens the hotel with the same
  stay). Tapping the map or the card's close button hides the card. A floating "Liste" button switches back.
- Harita on web desktop (from 1024 px): list left (one column of the same cards), sticky map right filling the
  height under the header. Hovering or focusing a card highlights its pin; clicking a pin highlights and scrolls to
  its card and opens a small popup card (photo, name, price, "Oteli görün").
- Pins: a rounded pill with "₺X" (the cards' nightly price rule, whole liras, Turkish format) on the surface colour with
  a teal border; selected = teal filled with white text. Undated search: a plain pin without price. No clustering in
  this phase. Each pin is pressable (hit area at least 44) with the label "<otel adı>, gecelik ₺X".
- Some results without coordinates: one line under the switch, "<n> otelin konumu henüz eklenmedi; bu oteller
  listede." Copy is formal Turkish, no emoji.

## 5. Look
Theme tokens only. Dark mode: web uses the OpenFreeMap dark style; the app uses `userInterfaceStyle` on iOS and a
small dark `customMapStyle` on Android, kept next to the theme. Pressed, hover and focus states on pins, switch,
cards and buttons. The map never hides the search card or the bottom bar.

## 6. Done when
Pure helpers with tests in both clients (jest, node:test): pinnable check, bounds, pin label, deep link per
platform, the missing-coordinates line. tsc and eslint 0 on the changed files, `scripts/check-icon-a11y.py` 0.
Emulator walk: a hotel's Konum section, "Haritada açın" opens Google Maps, Keşfet results Harita with pins, a bottom
card and "Oteli görün". Web screenshots at 1440 and 390 px, light and dark, of /hotels Harita and a hotel's Konum.
Dependencies are installed by the coordinator before the lane starts (`react-native-maps` in mobile, `maplibre-gl` in
frontend).
