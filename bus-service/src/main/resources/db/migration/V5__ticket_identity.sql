-- Passenger identity for U-ETDS reporting. Existing rows stay NULL (identity_number keeps its old meaning).
ALTER TABLE tickets ADD COLUMN identity_type VARCHAR(10);
ALTER TABLE tickets ADD COLUMN nationality VARCHAR(2);
ALTER TABLE tickets ADD CONSTRAINT chk_tickets_identity_type CHECK (identity_type IS NULL OR identity_type IN ('TCKN', 'PASSPORT'));
