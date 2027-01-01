-- D142 "Misafire gönder": facts for the guest document that the hotel enters itself. NULL = not stated, then the
-- document leaves the line out (nothing invented).
ALTER TABLE hotels ADD COLUMN check_in_from VARCHAR(5) CHECK (check_in_from ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');
ALTER TABLE hotels ADD COLUMN guest_phone VARCHAR(30) CHECK (guest_phone ~ '^\+?[0-9 ()-]{7,30}$');
