# SAVED-TRAVELLERS-CONTRACT (D114, 14.12.2026)

"Yolcularım": a customer keeps the people they travel with and fills a passenger form with one tap (Obilet and Enuygun
have it). Matters now that flights take several passengers (D112) and families (D115).

## 1. Data (crm-service, it owns the customer profile)
- Flyway next version: table `travellers` (id uuid, customer_id -> customers, first_name, last_name as on the ID,
  gender MALE|FEMALE, birth_date, nationality (ISO-2, default TR), identity_type TCKN|PASSPORT|null, identity_number,
  passport_country, passport_expiry, created_at, updated_at). At most 20 per customer. Deleting the customer deletes them.
- Rules (same as booking): names `^[\p{L} '\-]+$` up to 80; TCKN 11 digits with the official checksum (same algorithm
  as package-booking PassengerIdentity, with the same test vectors); passport 5-30 chars with country and expiry; birth
  date in the past. Errors 422 `TRAVELLER_INVALID` with the field; 409 `TRAVELLER_LIMIT` ("En fazla 20 yolcu
  kaydedebilirsiniz."); the same first name, last name and birth date again: 409 `TRAVELLER_EXISTS` ("Bu yolcu zaten
  kayıtlı.").
- Privacy (KVKK): only the owner reads and writes them; identity numbers are never logged; list responses give the full
  number only to the owner (it fills forms), the UI shows it masked ("*******1234").

## 2. API (gateway: authenticated customers)
`GET /api/customers/me/travellers` (sorted by last use, then name), `POST` (201 with the traveller),
`PUT /api/customers/me/travellers/{id}`, `DELETE /api/customers/me/travellers/{id}` (204), `POST .../{id}/used` (204,
sets last_used_at; the clients call it after an order with that traveller). Another customer's id: 404. API-DOCS.md.

## 3. UI (app and web, formal Turkish, theme tokens, light and dark)
- Profile: "Yolcularım" row -> list (name, "Yetişkin · 34 yaş" or "Çocuk · 8 yaş" from the birth date today, masked
  identity), "Yolcu ekle", edit, delete with "Yolcu silinsin mi?" confirm; empty state "Kayıtlı yolcunuz yok. Sık
  seyahat ettiğiniz kişileri ekleyin, yolcu bilgilerini tek dokunuşla doldurun." App: `mobile/src/app/travellers.tsx`
  (+ form); web: `/profile/travellers` (linked from the profile page).
- Passenger forms (flight INTERNAL and Duffel passenger cards incl. D115 child/infant cards, bus passenger forms): a
  chip row "Kayıtlı yolcular" above each card; a chip fills every field the card has; a traveller already used on
  another card of the same order is disabled; on child and infant cards only travellers whose age fits on the travel
  date are offered. Under a card not filled from a chip: a checkbox "Yolcularıma kaydet" (off by default); a card
  filled from a chip whose fields the customer then changed offers "Kayıtlı yolcuyu güncelle" instead. After the order is
  created (201) the client saves or updates the ticked passengers and calls `/used` for the chip-filled ones; a failure
  there never blocks the order (a quiet line "Yolcu kaydedilemedi.").
- Guests (not logged in) see no chips and no checkbox.
- Pure helpers with jest and node:test: traveller to card fields, age on a date, type fit, mask, duplicate key.

## 4. Done when
Gradle tests (CRUD, owner isolation, limits, TCKN checksum, duplicate), jest and node:test, a short live check with the
stack (create, list, use in a flight order, delete), then the phone.
