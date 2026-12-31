-- DECISIONS-3112 8.4 review: the refund job of a cancelled departure retries a failed refund with a growing pause
-- (only 409/422 end it); the order item keeps the meeting point it was sold with.
ALTER TABLE tour_holds ADD COLUMN refund_attempts INT NOT NULL DEFAULT 0;
ALTER TABLE tour_holds ADD COLUMN refund_next_at TIMESTAMPTZ;
ALTER TABLE tour_holds ADD COLUMN refund_final_error VARCHAR(500);
ALTER TABLE order_items ADD COLUMN tour_meeting_point VARCHAR(300);
CREATE INDEX idx_tour_holds_refund_due ON tour_holds (departure_id) WHERE status = 'CONFIRMED' AND refund_final_error IS NULL;
