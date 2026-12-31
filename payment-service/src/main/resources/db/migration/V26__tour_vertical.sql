-- DECISIONS-3112-CONTRACT 8.3: tours of travel agencies are a sales vertical. No default commission row is seeded:
-- without an admin-set TOUR rate the sale stays closed (422 COMMISSION_RATE_MISSING).
ALTER TABLE escrow_items DROP CONSTRAINT chk_escrow_vertical;
ALTER TABLE escrow_items ADD CONSTRAINT chk_escrow_vertical CHECK (vertical IN ('HOTEL','CAR','FLIGHT','BUS','TOUR'));
ALTER TABLE commission_rates DROP CONSTRAINT IF EXISTS commission_rates_vertical_check;
ALTER TABLE commission_rates ADD CONSTRAINT commission_rates_vertical_check CHECK (vertical IN ('HOTEL','CAR','FLIGHT','BUS','TOUR'));
