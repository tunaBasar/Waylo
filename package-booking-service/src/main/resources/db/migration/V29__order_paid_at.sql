-- D116 booking document "Ödeme tarihi": when the payment confirmed the order. Set once on PENDING -> CONFIRMED.
-- Older CONFIRMED orders have no exact payment time and stay NULL (the document hides the line), no backfill guess.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ NULL;
