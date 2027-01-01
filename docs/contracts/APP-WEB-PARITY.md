# App and web parity for customers (01.01.2027)

What a customer can do or read on the web and not in the app, and the other way round, for the contracts of tonight
(D125 to D147) and the customer pages. Checked by reading both sides (routes, screens and shared helpers), not on devices.
Each row: missing (built or to build), on purpose (why, one line), or not worth it.

## Built tonight because it was missing
| What | Web | App before | Now |
|---|---|---|---|
| Bus special request on the seat page, "Firmaya sor" for the wheelchair question (D129, y2) | seat page | cart only, no wheelchair ask | e2f86b7a: seat page field, prefill, travels with the cart item |
| Twin helpers checked automatically | some pairs (i18n, fx, error-text) | | 281c5d2f: every pair that names its twin, see below |

## Missing, not built (needs a decision)
| What | Web | App | Why not now |
|---|---|---|---|
| Statement as CSV (Excel), COMPANY-CUSTOMERS 2 | print (PDF) and CSV | PDF share only | a CSV file to share needs expo-file-system, a new native module and a new app build. Proposal: add it with the next app build |

## The same on both (checked)
Car season price lines (D125), car return record on the order, "Teslimde"/"Dönüşte" photos, deposit page and the approximate
foreign line, one-way return branches with fee, extra-day note, licence state line on the car card and in the cart, no car QR
while the licence is pending (order and document), seats per party and "N araç sepete ekle", company cancel help with the
search prefilled (COMPANY-CANCEL-HELP), date change and "aynı otel başka tarih" (CHANGE-DATE), short code under the QR
(SHORT-CODE), party QR note, tour trust facts (TOUR-TRUST), split bill, legal acceptance box and the pay gate (frog), invoice
block before payment, special requests in the cart and on the order (D129, TOUR from goat's 0597107c), term explainers
(TermHelp), seat plan front/back and the seat reader text, "Otel bulunamadı" loosen buttons, typed birth dates, bus
wheelchair statement and filter, never-silent main buttons (bus, flight, cart, sign-in, sign-up, e-mail change, split code).

## Different on purpose
| What | Web | App | Why |
|---|---|---|---|
| Special request field on the car offer card | on the card | in the cart line | the app asks for it in the cart, where every item has the field; same request, same endpoint |
| Promo code | on each product page | in the cart | one place in the app, the server applies it the same way |
| "Kiralamalarım" list (/rentals) | own page | car items in the order list with "Araçta"/"Tamamlandı" | the app's order list already shows the rental stage; a second list adds nothing |
| Trip plan timeline with budget | timeline component | the plan screen's own list with the budget | different layout, the same facts |
| Bus "no bus" links to flights and cars | links with from, to, date | the trip context (TRIP-CONTEXT) prefills the tabs | the app has no URL search; the context gives the same prefill |
| Booking document, contract | print pages | share as PDF | printing is a web thing, the app shares the file |
| Notifications list, offline ticket, push | none | app only | push and offline tickets are app features by design |
| Tour attendance (D147), bus boarding (D126), return dispute case file (D134), hotel and car desk screens | partner and admin web | none | company and operations screens, the app is for customers |

## Twin check
`mobile/__tests__/twins.test.ts` finds every web/app pair whose header names its twin ("Twin of …", "twins: …") and checks
that the code is equal, without comments, imports and the local t() stand-ins. Nine pairs are twins
in behaviour, not in text, and are listed in the test with the reason: DateChangePanel (DOM vs React Native), support API
client, legal pay gate (web focus vs app announce), licence way out (platform paths), place aliases (row types), rebook
(routes), pay watch (platform hook), car return (web adds company desk helpers), flight child fare (app text extractor).
A new pair is checked automatically as soon as its header names the twin.
