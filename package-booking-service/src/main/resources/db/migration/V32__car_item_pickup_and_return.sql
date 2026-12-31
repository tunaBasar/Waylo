-- DECISIONS-3112 1: a CAR item scanned at pickup keeps its escrow HELD (picked_up_at), the company's return record
-- (car-rental-events carRentalReturned) sets return_recorded_at, the release job opens the money once and sets
-- return_released_at. Items scanned before this change keep NULL picked_up_at: their escrow was released at the scan
-- and a return record never releases them again. order_items RLS (V12) needs no change for nullable columns.
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS picked_up_at TIMESTAMPTZ;
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS return_recorded_at TIMESTAMPTZ;
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS return_released_at TIMESTAMPTZ;
-- A final business answer of payment-service to the release (e.g. ESCROW_ALREADY_REFUNDED after a staff refund): the
-- release job stops trying that item and goes on with the others.
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS return_release_blocked VARCHAR(60);
CREATE INDEX IF NOT EXISTS idx_order_items_car_release_due ON order_items (return_recorded_at)
    WHERE picked_up_at IS NOT NULL AND return_recorded_at IS NOT NULL AND return_released_at IS NULL
      AND return_release_blocked IS NULL;
