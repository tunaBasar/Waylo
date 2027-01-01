-- D149 arrival facts of a hotel, entered by the owner (next to V30 check_in_from and guest_phone). NULL = not stated:
-- the guest then reads "Otel giriş saatini belirtmedi", nothing is assumed.
ALTER TABLE hotels ADD COLUMN check_in_until VARCHAR(5) CHECK (check_in_until ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');
ALTER TABLE hotels ADD COLUMN check_out_until VARCHAR(5) CHECK (check_out_until ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');
ALTER TABLE hotels ADD COLUMN extras_deposit VARCHAR(3) CHECK (extras_deposit IN ('YES', 'NO'));
ALTER TABLE hotels ADD COLUMN extras_deposit_text VARCHAR(120);
ALTER TABLE hotels ADD CONSTRAINT chk_hotels_extras_deposit_text CHECK (extras_deposit_text IS NULL OR extras_deposit = 'YES');
