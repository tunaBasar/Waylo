-- DECISIONS-3112-CONTRACT.md 3.2: seats the company sold itself (outside Waylo). A block takes the seat on the segment
-- [from_seq, to_seq) like a ticket and stays active until released_at is set. Blocks belong to one trip: a schedule that
-- creates trips never copies them. gender is optional (required by the service only when the neighbour seat is free).
CREATE TABLE seat_blocks (
    id               UUID PRIMARY KEY,
    organization_id  UUID         NOT NULL,
    trip_id          UUID         NOT NULL REFERENCES trips (id),
    seat_no          INT          NOT NULL,
    from_seq         INT          NOT NULL,
    to_seq           INT          NOT NULL,
    gender           VARCHAR(6),
    passenger_name   VARCHAR(150),
    note             VARCHAR(300),
    created_by       UUID         NOT NULL,
    released_at      TIMESTAMPTZ,
    released_by      UUID,
    created_at       TIMESTAMPTZ  NOT NULL,
    updated_at       TIMESTAMPTZ  NOT NULL,
    CONSTRAINT chk_seat_blocks_segment CHECK (from_seq >= 0 AND to_seq > from_seq),
    CONSTRAINT chk_seat_blocks_seat CHECK (seat_no >= 1),
    CONSTRAINT chk_seat_blocks_gender CHECK (gender IS NULL OR gender IN ('FEMALE', 'MALE'))
);
CREATE INDEX idx_seat_blocks_trip_active ON seat_blocks (trip_id) WHERE released_at IS NULL;

GRANT SELECT, INSERT, UPDATE ON seat_blocks TO waylo_app;

-- Same model as organization_settings (V8): customers (public) read active blocks for the seat map, a partner only its
-- authorized organizations, service and admin everything.
ALTER TABLE seat_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE seat_blocks FORCE ROW LEVEL SECURITY;
CREATE POLICY seat_blocks_read ON seat_blocks FOR SELECT
    USING (app_mode() <> 'partner' OR organization_id = ANY (app_org_ids()));
CREATE POLICY seat_blocks_insert ON seat_blocks FOR INSERT
    WITH CHECK (app_mode() IN ('service', 'admin') OR (app_mode() = 'partner' AND organization_id = ANY (app_org_ids())));
CREATE POLICY seat_blocks_update ON seat_blocks FOR UPDATE
    USING (app_mode() IN ('service', 'admin') OR (app_mode() = 'partner' AND organization_id = ANY (app_org_ids())))
    WITH CHECK (app_mode() IN ('service', 'admin') OR (app_mode() = 'partner' AND organization_id = ANY (app_org_ids())));
