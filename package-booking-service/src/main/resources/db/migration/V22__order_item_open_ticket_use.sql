-- BUS-COMPLIANCE-CONTRACT.md 10.2: the item's promo was an "Açık bilet" coupon: its source order and full value, so
-- payment-service clears that coupon's liability (and books a lost remainder as income) when the new ticket is settled.
ALTER TABLE order_items ADD COLUMN open_ticket_source_order_id UUID;
ALTER TABLE order_items ADD COLUMN open_ticket_amount NUMERIC(12,2);
-- A coupon worth the whole ticket makes the item's paid amount 0 (the order confirms without a card payment).
ALTER TABLE order_items DROP CONSTRAINT IF EXISTS order_items_unit_amount_check;
ALTER TABLE order_items ADD CONSTRAINT order_items_unit_amount_check CHECK (unit_amount >= 0);
