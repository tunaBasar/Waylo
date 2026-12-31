-- DECISIONS-3112-CONTRACT 8 (yasal seller box): a TOUR item keeps the tour, the agency's name and its approved TÜRSAB number
-- as they were at the sale. Other verticals and old rows stay NULL; RLS of order_items (V12) needs no change.
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS tour_id UUID NULL;
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS tour_agency_name VARCHAR(120) NULL;
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS tour_tursab_number VARCHAR(100) NULL;
