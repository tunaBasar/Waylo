-- DUFFEL-ADAPTER-CONTRACT.md 3.3 (fox 08.12): an unknown ticketing outcome is resolved by a job, never refunded at once.
-- ticketing_started_at: first ticketing attempt; after 30 minutes without an order at Duffel the hold becomes FAILED.
-- ticketing_notified: package-booking was told the late outcome (CONFIRMED or FAILED); retried until it is.
ALTER TABLE supplier_holds ADD COLUMN IF NOT EXISTS ticketing_started_at TIMESTAMPTZ;
ALTER TABLE supplier_holds ADD COLUMN IF NOT EXISTS ticketing_failure_code VARCHAR(40);
ALTER TABLE supplier_holds ADD COLUMN IF NOT EXISTS ticketing_notified BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE supplier_holds DROP CONSTRAINT IF EXISTS chk_supplier_holds_status;
ALTER TABLE supplier_holds ADD CONSTRAINT chk_supplier_holds_status
    CHECK (status IN ('HELD', 'CONFIRMED', 'CANCELLED', 'EXPIRED', 'TICKETING_UNKNOWN', 'FAILED'));
