-- passenger identity on seat holds (PASSENGER-IDENTITY-CONTRACT.md section 4, SHGM); existing rows stay NULL
ALTER TABLE seat_holds ADD COLUMN IF NOT EXISTS identity_type VARCHAR(10);
ALTER TABLE seat_holds ADD COLUMN IF NOT EXISTS identity_number VARCHAR(30);
ALTER TABLE seat_holds ADD COLUMN IF NOT EXISTS nationality VARCHAR(2);
