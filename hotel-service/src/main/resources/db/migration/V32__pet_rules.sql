-- D143 pets: the hotel's pet rule, shown on the hotel page, in the offer and on the order. Empty columns mean
-- "ask the hotel" (the client says "Kuralı otele sorun"). The fee is paid at the hotel, it is never part of our price.
-- A guide dog is not a pet: no rule, no fee (law), so nothing here is about guide dogs.
ALTER TABLE hotels ADD COLUMN pet_max_kg SMALLINT CHECK (pet_max_kg BETWEEN 1 AND 100);
ALTER TABLE hotels ADD COLUMN pet_kinds VARCHAR(120);
ALTER TABLE hotels ADD COLUMN pet_fee_per_night NUMERIC(10, 2) CHECK (pet_fee_per_night >= 0 AND pet_fee_per_night <= 100000);
ALTER TABLE hotels ADD COLUMN pet_rooms VARCHAR(200);
ALTER TABLE hotels ADD COLUMN pet_rule_updated_at TIMESTAMPTZ;
