-- V11: split bill share intents (SPLIT-BILL-CONTRACT.md section 3). A share intent is bound to (order, share, payer):
-- share_id is the package-booking order_split_shares id, customer_id is the payer. Single-payer intents keep share_id NULL
-- and stay unique per order; share intents are unique per (share, payer).
ALTER TABLE payment_intents ADD COLUMN share_id UUID;
ALTER TABLE payment_intents DROP CONSTRAINT payment_intents_order_id_key;
CREATE UNIQUE INDEX uq_payment_intents_single_order ON payment_intents (order_id) WHERE share_id IS NULL;
CREATE UNIQUE INDEX uq_payment_intents_share_payer ON payment_intents (share_id, customer_id) WHERE share_id IS NOT NULL;
CREATE INDEX idx_payment_intents_order ON payment_intents (order_id);
