-- D147 (01.01.2027): attendance of tour participants, like the bus boarding ticks (D126). One row per participant of a
-- confirmed tour hold (hold + index in its passenger list), ARRIVED ("Geldi") or NO_SHOW ("Gelmedi"); no row = not marked.
-- Information only: no money, refund, earnings or loyalty path reads this table. V57 (goc.py, buffalo).
CREATE TABLE IF NOT EXISTS tour_attendance (
    id               UUID PRIMARY KEY,
    hold_id          UUID        NOT NULL REFERENCES tour_holds (id) ON DELETE CASCADE,
    passenger_index  INT         NOT NULL CHECK (passenger_index >= 0),
    organization_id  UUID        NOT NULL,
    state            VARCHAR(16) NOT NULL CHECK (state IN ('ARRIVED', 'NO_SHOW')),
    marked_by        UUID        NOT NULL,
    marked_at        TIMESTAMPTZ NOT NULL,
    CONSTRAINT tour_attendance_one UNIQUE (hold_id, passenger_index)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON tour_attendance TO waylo_app;
ALTER TABLE tour_attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE tour_attendance FORCE ROW LEVEL SECURITY;
CREATE POLICY tour_attendance_tenant ON tour_attendance
    USING (app_mode() <> 'partner' OR organization_id = ANY (app_org_ids()))
    WITH CHECK (app_mode() <> 'partner' OR organization_id = ANY (app_org_ids()));
