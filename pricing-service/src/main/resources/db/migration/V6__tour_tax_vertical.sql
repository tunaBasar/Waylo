-- DECISIONS-3112-CONTRACT 8.3: the admin tax table takes TOUR rows. No rate is seeded, the admin sets it.
ALTER TABLE tax_rates DROP CONSTRAINT chk_tax_rates_vertical;
ALTER TABLE tax_rates ADD CONSTRAINT chk_tax_rates_vertical CHECK (vertical IN ('HOTEL', 'CAR', 'FLIGHT', 'BUS', 'TOUR'));
