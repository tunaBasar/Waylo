-- SHORT-CODE-CONTRACT (D140): the keyed hash (HMAC with the voucher secret and its own prefix) of the 8-sign short code.
-- Not unique: 31^8 codes, collisions are possible and answered inside one organization. Filled by the app (needs the secret).
ALTER TABLE vouchers ADD COLUMN short_code_hash VARCHAR(64);
CREATE INDEX idx_vouchers_short_code_hash ON vouchers (short_code_hash) WHERE short_code_hash IS NOT NULL;
CREATE INDEX idx_vouchers_short_code_todo ON vouchers (id) WHERE short_code_hash IS NULL;
