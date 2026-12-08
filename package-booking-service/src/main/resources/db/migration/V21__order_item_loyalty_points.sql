-- LOYALTY-CONTRACT.md 3.3: points spent on this item (its share of the order's "Puan indirimi"); the TL value is already
-- inside discount_amount (PLATFORM funded). Lets a later refund give back the item's share (section 4.1).
ALTER TABLE order_items ADD COLUMN loyalty_points INT;
ALTER TABLE order_items ADD CONSTRAINT chk_order_items_loyalty_points CHECK (loyalty_points IS NULL OR loyalty_points >= 0);
