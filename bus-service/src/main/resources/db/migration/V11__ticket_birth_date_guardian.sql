-- DECISIONS-3112-CONTRACT.md 3.1: birth date per passenger, guardian for a passenger under 18 on the departure day.
-- Old tickets keep NULL (sold before the rule). New holds require the birth date (HoldService).
ALTER TABLE tickets ADD COLUMN birth_date DATE;
ALTER TABLE tickets ADD COLUMN guardian_name VARCHAR(150);
ALTER TABLE tickets ADD COLUMN guardian_phone VARCHAR(30);
