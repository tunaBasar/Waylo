-- FLIGHT-AGENT-CONTRACT.md section 1: service fee per FLIGHT item (one passenger, one leg), snapshot taken when the order is
-- created. Platform revenue on top of the fare: the order total includes it, the escrow amount (subtotal) does not.
ALTER TABLE order_items ADD COLUMN service_fee_amount NUMERIC(12,2);
ALTER TABLE order_items ADD CONSTRAINT chk_order_items_service_fee CHECK (service_fee_amount IS NULL OR service_fee_amount >= 0);
