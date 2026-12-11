# TRIP-CONTEXT-CONTRACT (D106, 11.12.2026)

User finding on the phone (14:41): after choosing a hotel in Bodrum for 18-21.12 for two people, the Uçuş tab opened
empty and everything had to be typed again. Only the planner flow (PlanContext) carries city, dates and travellers;
the tabs and the home hero start from their own defaults. This contract makes the last search or stay fill every
other search form, in the app and on the web. Client only, no API change.

## 1. The trip context

One value per app session (app) / browser tab (web):

```
TripContext {
  city?: string                         // destination town as people say it: "Bodrum", "Antalya" (hotel city names)
  airport?: { code: string; title: string }        // destination airport when known ("BJV", "Milas-Bodrum (BJV)")
  origin?: { city?: string; airport?: { code: string; title: string } }   // where the traveller starts, when known
  start?: string                        // YYYY-MM-DD: check-in, outbound date, pick-up day
  end?: string                          // YYYY-MM-DD: check-out, return date, return day
  adults?: number
  source: 'HOTEL' | 'FLIGHT' | 'BUS' | 'CAR'
  at: number                            // ms, last write
}
```

Places, dates and counts only. Never names, e-mails, identity data or prices.
- App: React context in memory next to PlanProvider (same lifetime: survives tab switches and the login detour, not
  an app restart). Web: `sessionStorage` key `waylo.tripContext.v1` (JSON), read and written through one module.

## 2. Writers (a search is submitted or a stay is chosen)

| Event | Writes |
| --- | --- |
| Hotel search (Keşfet, home hero, /hotels) | city, start = check-in, end = check-out, adults |
| Hotel stay chosen (quote, PlanContext.setStay, hotel detail dates) | same as hotel search |
| Flight search | origin.airport = from (+ origin.city when the place has a city name), airport = to, city = the to-airport's city when known, start = date, end = return date (absent: end removed), adults |
| Bus search | origin.city = from, city = to, start = date, adults |
| Car search | city = pick-up city, start = pick-up day, end = return day |

Merge: a writer overwrites only the fields it knows; the others stay (a car search keeps adults and origin). When
the new city differs from the stored one and the writer gives no airport, the airport is removed (and the other way
round for a flight search). `source` and `at` are always set.

## 3. Readers (prefill)

A form is **untouched** until the customer edits any field of it. Precedence, highest first: URL or route params
(deep links, the planner, "Uçak seçenekleri" links) > restored state (login detour, returnState) > what the customer
typed > trip context > the form's own defaults. Prefill runs on mount and again on screen/tab focus when the context
changed since the last prefill and the form is still untouched. It never starts a search by itself. In the app a
tab does not refill from a context its own vertical wrote (the tab keeps its state and already shows that search).

| Form | Prefill |
| --- | --- |
| Hotels (Keşfet tab, home hero, /hotels) | city = city (or the airport's city); check-in/out = start/end (end missing: start + 1 night); adults |
| Flights (Uçuş tab, /flights) | to = airport, else the city resolved with the planner's airport resolution (exactly one airport: use it; several or none: leave empty); from = origin.airport, else origin.city resolved the same way; date = start; return = end (round trip) or one-way when no end; adults clamped to the flight limits |
| Bus (Otobüs tab, /bus) | to = city when it is a bus city (case and Turkish-letter insensitive match with the terminal cities); from = origin.city under the same rule; date = start; adults when the form has a count |
| Cars (Araç tab, /vehicles) | pick-up city = city when the car search knows it (branches of that city, as the planner's car step picks them); pick-up = start, return = end at the planner's default times (carTimes); no end: the form default length |

Validity: dates before today (Europe/Istanbul) are dropped, end <= start drops end, adults are clamped per form.
Inside the planner flow the active plan keeps precedence (the planner already passes everything); PlanContext.setStay
also writes the trip context so a stay chosen in the planner fills the tabs afterwards.

## 4. What the customer sees

When at least one field of an untouched form came from the trip context, one muted line sits right above the search
button: "Son aramanızdaki bilgilerle dolduruldu." followed by a text button "Temizle" (44 pt / 44 px target,
accessibility label "Doldurulan bilgileri temizle"). Temizle resets that form to its own defaults and marks it
touched, so it does not refill. The line disappears once the customer edits the form. Formal "siz", correct Turkish
letters, theme tokens only (PHOTO-LED-DESIGN-CONTRACT), dark mode.

## 5. Bus empty result (D108)

The bus result tells a missing route apart from a missing date, using the low-fare strip that is already loaded:
- the strip has no priced day at all: "Bu güzergahta otobüs seferi bulunmuyor. Uçak ya da araç kiralama seçeneklerine
  bakın." with the existing alternatives;
- other days have trips but not the chosen one: "Bu tarihte otobüs yok." plus the nearest priced day as a button
  ("En yakın sefer: 19 Aralık Cumartesi") that selects that day, and the existing alternatives;
- strip not loaded or failed: today's text "Bu tarihte otobüs yok. Uçak ya da araç kiralama seçeneklerine bakın."

## 6. Tests

The merge (2), the per-form prefill mapping and validity (3) and the bus empty decision (5) are pure functions with
unit tests: jest in mobile/__tests__, node tests next to the existing frontend lib tests.

## 7. Not in scope

Keeping the context across app restarts or on the server, automatic searches, filling passenger names.
