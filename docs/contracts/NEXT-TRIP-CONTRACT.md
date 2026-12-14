# NEXT-TRIP-CONTRACT (D117, 14.12.2026)

The first thing a customer with a booking wants on opening the app: the next trip, how far away it is, and the ticket.
Ticket apps (Obilet, Enuygun) show it on top of the home screen.

## 1. Data (package-booking, the only backend change)
- Order items already store the start and end of every service; the response lacks the hotel dates: add
  `checkIn` and `checkOut` (yyyy-MM-dd, hotel items; null otherwise) to OrderItemResponse and its mapping, with a test.
  Start of an item: hotel checkIn (at 14:00 Istanbul for ordering only, never shown as a time), flight
  flight.departureAt, bus and car pickupAt. API-DOCS.md.

## 2. Next trip (pure helper in both clients, jest and node:test)
- `nextTrip(orders, now)`: among CONFIRMED orders (also with some items cancelled), the item that starts soonest and
  has not ended (end: hotel checkOut, flight arrivalAt or departureAt, bus and car returnAt); cancelled items never
  count. Null when there is none. Shared orders (split bill participant) count too.
- Countdown text from Istanbul calendar days: "Bugün", "Yarın", "3 gün sonra"; an ongoing stay or rental reads "Devam
  ediyor". Title per vertical, only from fields the order has: flight "IST → AYT · WD2012" (route from the item when
  present, else the description), hotel the hotel name from the description, bus and car the description; the date
  line "9 Ocak Cuma, 06:30" (hotels: "9-11 Ocak, 2 gece").

## 3. UI (formal Turkish, theme tokens, light and dark, pressed and focus states)
- App: a card "Yaklaşan yolculuğunuz" at the top of the Keşfet tab (above the search) for signed-in customers who have
  a next trip: vertical icon, title, date line, countdown chip, and two actions: "Ayrıntılar" (order detail) and
  "Rezervasyon belgesi" (the D116 button). Loading quietly (no skeleton flash when there is no trip); errors hide the card.
- Web: the same card on the customer home (/) above the search for signed-in customers.
- Nothing invented: no weather, no gate, no boarding time.

## 4. Done when
Gradle package-booking test for the two fields, jest and node:test for nextTrip and the texts, a look on the emulator
and the web, then the phone.
