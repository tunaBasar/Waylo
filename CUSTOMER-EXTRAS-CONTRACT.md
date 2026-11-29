# Customer extras contract (night shift 2026-11-29)

Small competitor-driven additions that need no backend change. Owner: clients only.

## 1. Share a hotel (Booking, Airbnb: share button on every listing)
Students plan trips together (split bill, D13), and the first step is sending a hotel to friends.
- Mobile hotel detail (`/hotel/[id]` and the planner hotel page `/plan/hotel/[id]`): a share icon button in the header
  area, accessibility label "Oteli paylaş", 44 pt. It opens the system share sheet (`Share.share` from react-native, no
  new dependency) with the message "{hotel name}, {city}\n{WEB_URL}/hotels/{id}". `WEB_URL` comes from
  `EXPO_PUBLIC_WEB_URL` through `src/config.ts`; when it is not set the button is not rendered (never share a link that
  does not open). A cancelled share is not an error.
- Web hotel page and planner hotel page: a "Paylas" button. `navigator.share({ title, text, url })` when available,
  otherwise copy the URL to the clipboard and show "Baglanti kopyalandi" for a few seconds in a polite live region;
  when both fail, show the URL in a read-only field so it can be copied by hand. The shared URL is the hotel page
  without personal data (no dates from the user's session; dates are not personal, but keep the link stable: plain
  `/hotels/{id}`).
- Pure helpers (message text, URL building, the "not configured" rule) with jest (mobile) and node (web) tests.

## 2. Low-fare strip in the planner transport step
The planner's flight legs already show day-shift buttons around the stay dates. Show the section 10 low-fare strip
(SEARCH-DISCOVERY-CONTRACT.md) above each flight leg instead of making the customer step day by day: outbound strip
centred on the check-in date, return strip on the check-out date, same chip component and rules (unique "En ucuz",
selected day visible, hidden on error). Picking a chip changes that leg's date exactly like the existing day-shift
buttons do (keep them for keyboard and screen reader users, or drop them only if the strip covers the same range).
The bus leg gets the section 11 strip the same way. Mobile planner transport screen and web `/plan/transport`.

## 3. Passenger 1 prefilled from the account (06:45)
On the flight offer screens (web `/flights/offer`, mobile `/flight/[id]`) and the bus passenger form, the first
passenger's first and last name are prefilled from the signed-in customer's profile when the fields are still empty
(the customer can change them; nothing is prefilled for guests). Identity numbers are never prefilled or stored (D17).
Pure helper (which profile fields, when to prefill) with tests.

## 4. Country names in Turkish (06:45)
Customer-facing hotel locations show the country in Turkish: "Turkey", "TR", "Türkiye" and "Turkiye" display as
"Türkiye" on mobile and "Turkiye" on web (each app's text style); other values are shown unchanged. One small display
helper per client, used wherever a hotel's "city, country" line is rendered; tests for the helper. Data is not changed.
