-- D120 booking document: the hotel of a HOTEL item and the return branch of a CAR item, taken from the hold.
-- Old rows stay NULL (no backfill, nothing invented). order_items RLS (V12) needs no change for nullable columns.
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS hotel_id UUID NULL;
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS return_branch_id UUID NULL;
