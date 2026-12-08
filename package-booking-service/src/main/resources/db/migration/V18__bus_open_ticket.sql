-- BUS-COMPLIANCE-CONTRACT.md section 5.2: a late bus cancellation ends with an "Açık bilet" coupon instead of a refund.
-- open_ticket_code: the coupon issued for the cancelled order (same code on every bus item of the order).
ALTER TABLE order_items DROP CONSTRAINT chk_item_cancel_outcome;
ALTER TABLE order_items ADD CONSTRAINT chk_item_cancel_outcome CHECK (cancel_outcome IS NULL OR cancel_outcome IN
    ('REFUND','NO_REFUND','NO_SHOW','OPEN_TICKET'));
ALTER TABLE order_items ADD COLUMN open_ticket_code VARCHAR(50);
