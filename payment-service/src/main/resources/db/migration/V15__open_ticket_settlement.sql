-- BUS-COMPLIANCE-CONTRACT.md 10.2: open-ticket coupons and zero-amount orders.
-- (a) A coupon worth the whole price makes the charged amount 0: allowed when the whole price is a discount.
ALTER TABLE escrow_items DROP CONSTRAINT chk_escrow_charged;
ALTER TABLE escrow_items ADD CONSTRAINT chk_escrow_charged CHECK (charged_amount >= 0 AND discount_amount >= 0
    AND charged_amount = gross_amount - discount_amount AND (charged_amount > 0 OR discount_amount > 0));
-- (b) The item was (partly) paid with an open-ticket coupon: the coupon's source order and its full value, so the release
--     clears OPEN_TICKET_LIABILITY of that source order instead of booking a marketing cost.
ALTER TABLE escrow_items ADD COLUMN open_ticket_source_order_id UUID;
ALTER TABLE escrow_items ADD COLUMN open_ticket_amount NUMERIC(12,2);
-- (c) Liability of an expired unused coupon, and the lost remainder of a bigger coupon, become platform income.
ALTER TABLE ledger_entries DROP CONSTRAINT chk_ledger_account;
ALTER TABLE ledger_entries ADD CONSTRAINT chk_ledger_account CHECK (account IN
    ('CUSTOMER_PAYMENT','CUSTOMER_FUNDS_HELD','PLATFORM_COMMISSION','SUPPLIER_PAYABLE',
     'SUPPLIER_PAID','CUSTOMER_REFUND','PROVIDER_FEE','PLATFORM_DISCOUNT_COST','OPEN_TICKET_LIABILITY',
     'PLATFORM_SERVICE_FEE','OPEN_TICKET_INCOME'));
