-- flight passenger identity (PASSENGER-IDENTITY-CONTRACT.md section 4, SHGM); existing rows stay NULL
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS passenger_identity_type VARCHAR(10);
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS passenger_identity_number VARCHAR(30);
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS passenger_nationality VARCHAR(2);
