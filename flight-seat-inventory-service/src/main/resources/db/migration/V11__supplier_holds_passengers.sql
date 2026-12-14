-- D112 (DUFFEL-PASSENGERS-BAGS-CONTRACT.md 3): every passenger of a Duffel hold.
-- passengers_json: [{index, duffelPassengerId, givenName, familyName, title, gender, bornOn, email, phone,
--   passportNumber, passportCountry, passportExpiry, passportLast3}] in the offer's passenger order; the passport
--   number is dropped like the single-passenger column. Null on old holds: the single-passenger columns are used.
-- seat_services_json grows to services of kind SEAT (default for old rows) or BAG with quantity and passengerIndex.
ALTER TABLE supplier_holds ADD COLUMN IF NOT EXISTS passengers_json TEXT;
-- the offer's cabin (ECONOMY, PREMIUM_ECONOMY, BUSINESS, FIRST); null on old holds = ECONOMY.
ALTER TABLE supplier_holds ADD COLUMN IF NOT EXISTS cabin VARCHAR(20);
