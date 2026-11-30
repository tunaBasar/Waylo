-- arrival instant of flight order items, filled from the flight hold for items created from now on
-- older items stay null, no backfill because the flight data lives in flight-service
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS arrival_at TIMESTAMPTZ;
