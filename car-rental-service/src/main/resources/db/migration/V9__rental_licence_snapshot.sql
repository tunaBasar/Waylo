-- Snapshot of the renter's approved driving licence taken when the hold passes the licence gate, so the partner sees
-- what was verified even if the per-user licence record changes later. No photos, no birth date. Nullable: older rentals.
ALTER TABLE rentals ADD COLUMN licence_class VARCHAR(8);
ALTER TABLE rentals ADD COLUMN licence_expiry_date DATE;
ALTER TABLE rentals ADD COLUMN licence_verified_at TIMESTAMPTZ;
ALTER TABLE rentals ADD COLUMN licence_full_name VARCHAR(200);
