-- BUS-BOARDING-CONTRACT.md (D126): who really got on. Information only, nothing in money, refunds or earnings reads it.
-- tickets_tenant (V3) already limits a partner to the tickets of its own bookings, for reads and updates.
ALTER TABLE tickets ADD COLUMN boarded_at TIMESTAMPTZ;
ALTER TABLE tickets ADD COLUMN boarded_by UUID;
ALTER TABLE tickets ADD CONSTRAINT chk_tickets_boarded CHECK ((boarded_at IS NULL) = (boarded_by IS NULL));
-- the conductor's trip list asks one company's trips in a departure window
CREATE INDEX idx_trips_org_departure ON trips (organization_id, departure_at);
