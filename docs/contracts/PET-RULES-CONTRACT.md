# D143 pet rules (lane ozel-istek)

Source: notes/feedback/2027-01-01/z7-kopekli.md. Smallest solution: facts the company states, nothing invented.

## 1. Hotel (hotel-service V32, columns on `hotels`)
`pet_max_kg` (1..100), `pet_kinds` (text, 120), `pet_fee_per_night` (TRY, 0..100000, 0 = free), `pet_rooms` (text, 200),
`pet_rule_updated_at`. NULL = not stated.
- `GET /api/hotels/{id}/pet-rule` public: `{maxKg, kinds, feePerNight, rooms, updatedAt}`.
- `PUT /api/hotels/{id}/pet-rule` hotel manager, same body; blank texts become NULL; links and `< >` give 400 INVALID_PET_RULE.
- The fee is paid at the hotel and is never part of our price or any total.

Clients: hotel page (when `pets_allowed` or a stated fact), offer (above the special request) and order (hotel items).
When kilos, animals or fee is missing they show "Kuralı otele sorun"; in the offer it is a button that appends
"Evcil hayvanla geliyorum: tür, kilo." to the special request. The HOTEL quick choice `pet` gives the same sentence.

## 2. Bus and car companies
- Bus (bus-service V17): `organization_settings.pet_rule` (300). Partner: `GET/PUT /api/bus-partner/organizations/{org}/settings`
  field `petRule` (null = unchanged, "" = clear). Public: `GET /api/bus-trips/pet-rule?organizationId=` `{organizationId, petRule}`.
- Car (car-rental-service V17): table `car_company_rules` (RLS like category_rates). Partner:
  `GET/PUT /api/partner/organizations/{org}/car-pet-rule` `{petRule}`. Public: `GET /api/car-offers/pet-rule?organizationId=`.
- Shown before buying as "Evcil hayvan kuralı: …"; nothing at all when NULL.

## 3. Guide dogs
A guide dog is not a pet: by law always accepted and free. None of these rules or fees applies; the partner forms say so.

## 4. Help
One FAQ entry (web lib/faq.ts, app features/help/faq.ts) found with "köpek", "kedi", "evcil".
