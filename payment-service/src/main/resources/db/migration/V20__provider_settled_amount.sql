-- IYZICO-CONTRACT.md 4.1-4.3: what the provider pays the sub-merchant directly on approval (subMerchantPrice, 0 for TEST),
-- snapshot at capture per escrow item and per split allocation row; the payout wallet counts only the rest.
-- refund_needs_admin: iyzico refused the refund of a released item (money already left), "İade iyzico panelinden yapılmalı".
ALTER TABLE escrow_items ADD COLUMN provider_settled_amount NUMERIC(12,2) NOT NULL DEFAULT 0
    CHECK (provider_settled_amount >= 0);
ALTER TABLE escrow_items ADD CONSTRAINT chk_escrow_provider_settled CHECK (provider_settled_amount <= supplier_amount);
ALTER TABLE escrow_items ADD COLUMN refund_needs_admin BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE share_item_allocations ADD COLUMN provider_settled_amount NUMERIC(12,2) NOT NULL DEFAULT 0
    CHECK (provider_settled_amount >= 0);
CREATE INDEX idx_escrow_refund_needs_admin ON escrow_items (refund_needs_admin) WHERE refund_needs_admin;
