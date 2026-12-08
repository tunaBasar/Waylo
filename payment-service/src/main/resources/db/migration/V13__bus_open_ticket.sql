-- BUS-COMPLIANCE-CONTRACT.md section 5.2: a bus cancellation after the 12 h deadline keeps the money with the platform
-- as an "Açık bilet" coupon (new ledger account, new settlement reason; the escrow item ends RELEASED with no supplier share).
ALTER TABLE ledger_entries DROP CONSTRAINT chk_ledger_account;
ALTER TABLE ledger_entries ADD CONSTRAINT chk_ledger_account CHECK (account IN
    ('CUSTOMER_PAYMENT','CUSTOMER_FUNDS_HELD','PLATFORM_COMMISSION','SUPPLIER_PAYABLE',
     'SUPPLIER_PAID','CUSTOMER_REFUND','PROVIDER_FEE','PLATFORM_DISCOUNT_COST','OPEN_TICKET_LIABILITY'));

ALTER TABLE escrow_items DROP CONSTRAINT chk_escrow_settlement_reason;
ALTER TABLE escrow_items ADD CONSTRAINT chk_escrow_settlement_reason CHECK (settlement_reason IS NULL OR settlement_reason IN
    ('REDEMPTION','TICKETING','CANCEL_NO_REFUND','NO_SHOW','CANCEL_REFUND','CANCEL_OPEN_TICKET'));
