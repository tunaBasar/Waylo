-- DUFFEL-ADAPTER-CONTRACT.md 3, 6, 9: international flag (no FLIGHT KDV, D93), Duffel itinerary and conditions of carriage,
-- several e-ticket numbers (comma separated) on one FLIGHT item
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS international BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS flight_segments_json TEXT;
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS conditions_of_carriage_url VARCHAR(500);
ALTER TABLE order_items ALTER COLUMN ticket_number TYPE VARCHAR(400);
ALTER TABLE order_items ALTER COLUMN pnr TYPE VARCHAR(20);
