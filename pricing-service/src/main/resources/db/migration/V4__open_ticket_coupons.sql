-- BUS-COMPLIANCE-CONTRACT.md section 5.2: the "Açık bilet" coupon is a promo code bound to one customer and issued once
-- per cancelled purchase. Both columns stay NULL on ordinary promo codes.
ALTER TABLE promo_codes ADD COLUMN customer_id VARCHAR(100);
ALTER TABLE promo_codes ADD COLUMN source_order_id UUID;
CREATE UNIQUE INDEX uq_promo_codes_source_order ON promo_codes (source_order_id) WHERE source_order_id IS NOT NULL;
CREATE UNIQUE INDEX uq_promo_codes_code_open_ticket ON promo_codes (code) WHERE source_order_id IS NOT NULL;
CREATE INDEX idx_promo_codes_customer ON promo_codes (customer_id) WHERE customer_id IS NOT NULL;
