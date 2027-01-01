-- D145 follow-up (frog 01.01.2027, seeds 797791/871857): a captured share of an open split is booked at once on its own
-- account (customer money waiting for the split), moved on to the escrow at funding or refunded from it. Constraint only,
-- no data: shares captured before this version get their entry when their split is funded or refunded.
ALTER TABLE ledger_entries DROP CONSTRAINT chk_ledger_account;
ALTER TABLE ledger_entries ADD CONSTRAINT chk_ledger_account CHECK (account IN
    ('CUSTOMER_PAYMENT','CUSTOMER_FUNDS_HELD','PLATFORM_COMMISSION','SUPPLIER_PAYABLE',
     'SUPPLIER_PAID','CUSTOMER_REFUND','PROVIDER_FEE','PLATFORM_DISCOUNT_COST','OPEN_TICKET_LIABILITY',
     'PLATFORM_SERVICE_FEE','OPEN_TICKET_INCOME','SUPPLIER_SETTLEMENT','WITHHOLDING_TAX_PAYABLE','SPLIT_SHARE_PENDING'));
