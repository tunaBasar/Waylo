-- D110 (SEAT-MAP-CONTRACT.md 6.3): part of a ticketed DUFFEL item refunded at settlement because the airline refused the
-- chosen seat (seat amount x charged / gross, rounded down). A later refundSettled is capped at charged minus this amount.
ALTER TABLE escrow_items ADD COLUMN IF NOT EXISTS seat_refund_amount NUMERIC(12, 2) NOT NULL DEFAULT 0;
