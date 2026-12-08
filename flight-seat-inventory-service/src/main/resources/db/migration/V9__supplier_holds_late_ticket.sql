-- fox D98: a paid Duffel hold order without e-tickets is never failed at 30 minutes. 30 minutes: admin warning
-- ("Bilet gecikiyor"), then hourly checks; 24 hours: cancelled at Duffel, or TICKETING_REVIEW when that is not possible.
-- ticketing_late_warned_at: when the late warning was raised. ticketing_checked_at: last hourly check.
ALTER TABLE supplier_holds ADD COLUMN IF NOT EXISTS ticketing_late_warned_at TIMESTAMPTZ;
ALTER TABLE supplier_holds ADD COLUMN IF NOT EXISTS ticketing_checked_at TIMESTAMPTZ;
ALTER TABLE supplier_holds DROP CONSTRAINT IF EXISTS chk_supplier_holds_status;
ALTER TABLE supplier_holds ADD CONSTRAINT chk_supplier_holds_status
    CHECK (status IN ('HELD', 'CONFIRMED', 'CANCELLED', 'EXPIRED', 'TICKETING_UNKNOWN', 'FAILED', 'TICKETING_REVIEW'));
