-- V8: loyalty ledger (LOYALTY-CONTRACT.md section 1). customers.loyalty_points stays the spendable balance, held_points
-- the points reserved by unpaid orders. Every change of either happens in the same transaction as its ledger row, with
-- the customer row locked (SELECT ... FOR UPDATE). Existing customers start at 0 points (no back-award, section 6).
ALTER TABLE customers ADD COLUMN held_points INT NOT NULL DEFAULT 0;
-- the old manual endpoint accepted negative additions; the ledger never lets a balance go below zero
UPDATE customers SET loyalty_points = 0 WHERE loyalty_points < 0;
ALTER TABLE customers ADD CONSTRAINT chk_customers_loyalty_points_non_negative CHECK (loyalty_points >= 0);
ALTER TABLE customers ADD CONSTRAINT chk_customers_held_points_non_negative CHECK (held_points >= 0);

CREATE TABLE loyalty_transactions (
    id               UUID         PRIMARY KEY,
    customer_id      UUID         NOT NULL REFERENCES customers (id),
    type             VARCHAR(12)  NOT NULL,
    -- signed effect on the spendable balance (EARN +, HOLD -, COMMIT 0, RELEASE +, RETURN +, REVERSAL -, ADJUST +/-)
    points           INT          NOT NULL,
    order_id         UUID,
    order_item_id    UUID,
    idempotency_key  VARCHAR(160) NOT NULL UNIQUE,
    note             VARCHAR(500),
    created_by       VARCHAR(64),
    created_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_loyalty_tx_type CHECK (type IN ('EARN', 'HOLD', 'COMMIT', 'RELEASE', 'RETURN', 'REVERSAL', 'ADJUST'))
);

CREATE INDEX idx_loyalty_tx_customer_created ON loyalty_transactions (customer_id, created_at DESC);
CREATE INDEX idx_loyalty_tx_order ON loyalty_transactions (order_id);
