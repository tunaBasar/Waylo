-- PERSONA-FIXES-CONTRACT.md 12.21: the share's part of the item's service fee (Waylo revenue, no supplier part).
-- NULL on rows stored before: they keep today's behaviour.
ALTER TABLE share_item_allocations ADD COLUMN service_fee_amount NUMERIC(12, 2);
