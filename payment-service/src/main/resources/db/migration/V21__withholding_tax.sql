-- IYZICO-CONTRACT.md 9 and 9.1 (D97, D99): e-ticaret stopajı. The rate is a dated row (a new rate is a new row).
CREATE TABLE withholding_tax_rates (
    id          UUID PRIMARY KEY,
    valid_from  DATE NOT NULL UNIQUE,
    rate        NUMERIC(6,4) NOT NULL CHECK (rate >= 0 AND rate < 1),
    source_note VARCHAR(500) NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO withholding_tax_rates (id, valid_from, rate, source_note) VALUES
    ('7b1d0c3e-9a52-4f61-8c1e-2025010100a1', DATE '2025-01-01', 0.0100,
     'GVK 94/1-(19) ve KVK 15/1-(h) (7524 sayılı Kanun md. 33); oran %1: 9284 sayılı CK (RG 22.12.2024); 330 Seri No.lu GVGT (RG 31.12.2024)');

-- Snapshot per escrow item at capture; withholding_tax_amount is deducted from supplier_amount (and so subMerchantPrice).
ALTER TABLE escrow_items ADD COLUMN withholding_base NUMERIC(12,2) CHECK (withholding_base IS NULL OR withholding_base >= 0);
ALTER TABLE escrow_items ADD COLUMN withholding_rate NUMERIC(6,4) CHECK (withholding_rate IS NULL OR withholding_rate >= 0);
ALTER TABLE escrow_items ADD COLUMN withholding_tax_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (withholding_tax_amount >= 0);
-- a release-month refund reverses the WITHHOLDING_TAX_PAYABLE row; a later month is not corrected (GİB)
ALTER TABLE escrow_items ADD COLUMN withholding_reversed_at TIMESTAMPTZ;

ALTER TABLE escrow_items DROP CONSTRAINT chk_escrow_split;
-- PLATFORM: supplier + commission + withholding = gross. PARTNER: ... = net (partner bears the discount).
ALTER TABLE escrow_items ADD CONSTRAINT chk_escrow_split CHECK (
    commission_amount + supplier_amount + withholding_tax_amount
        = CASE WHEN discount_funded_by = 'PARTNER' THEN charged_amount ELSE gross_amount END);

CREATE INDEX idx_escrow_withholding_release ON escrow_items (released_at) WHERE withholding_tax_amount > 0;

ALTER TABLE ledger_entries DROP CONSTRAINT chk_ledger_account;
ALTER TABLE ledger_entries ADD CONSTRAINT chk_ledger_account CHECK (account IN
    ('CUSTOMER_PAYMENT','CUSTOMER_FUNDS_HELD','PLATFORM_COMMISSION','SUPPLIER_PAYABLE',
     'SUPPLIER_PAID','CUSTOMER_REFUND','PROVIDER_FEE','PLATFORM_DISCOUNT_COST','OPEN_TICKET_LIABILITY',
     'PLATFORM_SERVICE_FEE','OPEN_TICKET_INCOME','SUPPLIER_SETTLEMENT','WITHHOLDING_TAX_PAYABLE'));
