-- V12: escrow per share payment (SPLIT-BILL-CONTRACT.md section 7). share_offset is where the share starts in the order
-- total (NULL for share intents created before this change and for single-payer intents). share_item_allocations holds the
-- exact part of every order item a share payment covers (7.1), with the provider item ref of that payment.
ALTER TABLE payment_intents ADD COLUMN share_offset NUMERIC(12, 2);

CREATE TABLE share_item_allocations (
    id                UUID PRIMARY KEY,
    payment_intent_id UUID          NOT NULL REFERENCES payment_intents (id),
    order_id          UUID          NOT NULL,
    order_item_id     UUID          NOT NULL,
    amount            NUMERIC(12, 2) NOT NULL,
    supplier_amount   NUMERIC(12, 2) NOT NULL,
    platform_cost     NUMERIC(12, 2) NOT NULL DEFAULT 0,
    provider_item_ref VARCHAR(255),
    status            VARCHAR(16)   NOT NULL,
    settled_at        TIMESTAMPTZ,
    created_at        TIMESTAMPTZ   NOT NULL,
    CONSTRAINT uq_share_item_allocations_intent_item UNIQUE (payment_intent_id, order_item_id)
);
CREATE INDEX idx_share_item_allocations_order_item ON share_item_allocations (order_id, order_item_id);
