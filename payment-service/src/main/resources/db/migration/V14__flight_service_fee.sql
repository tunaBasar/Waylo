-- FLIGHT-AGENT-CONTRACT.md section 1.3: the flight service fee is platform revenue at capture, never escrowed for a
-- partner and never part of a payout. Its own ledger account; a refund (airline, Waylo or admin cancel) reverses it.
ALTER TABLE ledger_entries DROP CONSTRAINT chk_ledger_account;
ALTER TABLE ledger_entries ADD CONSTRAINT chk_ledger_account CHECK (account IN
    ('CUSTOMER_PAYMENT','CUSTOMER_FUNDS_HELD','PLATFORM_COMMISSION','SUPPLIER_PAYABLE',
     'SUPPLIER_PAID','CUSTOMER_REFUND','PROVIDER_FEE','PLATFORM_DISCOUNT_COST','OPEN_TICKET_LIABILITY',
     'PLATFORM_SERVICE_FEE'));
