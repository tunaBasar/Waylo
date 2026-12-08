-- BUS-COMPLIANCE-CONTRACT.md 10.2: an order fully paid by an open-ticket coupon has a 0 TL payment intent (confirmed
-- without a PSP call, provider id ZERO-...). V15 relaxed escrow_items only; the intent itself must allow 0 too.
ALTER TABLE payment_intents DROP CONSTRAINT IF EXISTS payment_intents_amount_check;
ALTER TABLE payment_intents ADD CONSTRAINT payment_intents_amount_check CHECK (amount >= 0);
