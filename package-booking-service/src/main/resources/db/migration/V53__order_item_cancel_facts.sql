-- COMPANY-CANCEL-HELP-CONTRACT.md (D139): who cancelled an order item, why and when. The order page tells the customer what
-- happened and what he can do next, the support case view shows the state of this moment with the time of the last change.
-- Null on rows cancelled before this migration (the screens then leave the line out).
ALTER TABLE order_items ADD COLUMN cancelled_by VARCHAR(12);
ALTER TABLE order_items ADD COLUMN cancel_reason VARCHAR(1000);
ALTER TABLE order_items ADD COLUMN cancelled_at TIMESTAMPTZ;
ALTER TABLE order_items ADD CONSTRAINT order_items_cancelled_by_check
    CHECK (cancelled_by IS NULL OR cancelled_by IN ('CUSTOMER', 'SELLER', 'WAYLO'));
