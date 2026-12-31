-- DECISIONS-3112-CONTRACT 1: the QR scan marks the rental picked up (the money stays held), the company records the
-- return and that opens the money. Status stays CONFIRMED (availability and HoldService are unchanged), the pickup is a
-- timestamp. Old rentals keep NULL.
ALTER TABLE rentals ADD COLUMN picked_up_at TIMESTAMPTZ;
ALTER TABLE rentals ADD COLUMN pickup_odometer INT CHECK (pickup_odometer IS NULL OR pickup_odometer >= 0);
ALTER TABLE rentals ADD COLUMN pickup_fuel SMALLINT CHECK (pickup_fuel IS NULL OR pickup_fuel BETWEEN 0 AND 8);
-- 1.6: daily reminder to the company while the return is not recorded, at most 5.
ALTER TABLE rentals ADD COLUMN return_reminders_sent INT NOT NULL DEFAULT 0;
ALTER TABLE rentals ADD COLUMN return_reminder_at TIMESTAMPTZ;

-- One row per version of the return record. The highest version is the current one, older ones are kept.
CREATE TABLE rental_returns (
    id               UUID PRIMARY KEY,
    rental_id        UUID          NOT NULL REFERENCES rentals (id),
    organization_id  UUID          NOT NULL,
    version          INT           NOT NULL CHECK (version >= 1),
    returned_at      TIMESTAMPTZ   NOT NULL,
    pickup_odometer  INT CHECK (pickup_odometer IS NULL OR pickup_odometer >= 0),
    return_odometer  INT CHECK (return_odometer IS NULL OR return_odometer >= 0),
    pickup_fuel      SMALLINT CHECK (pickup_fuel IS NULL OR pickup_fuel BETWEEN 0 AND 8),
    return_fuel      SMALLINT CHECK (return_fuel IS NULL OR return_fuel BETWEEN 0 AND 8),
    vehicle_condition VARCHAR(16)  NOT NULL CHECK (vehicle_condition IN ('NO_DAMAGE', 'DAMAGE')),
    note             VARCHAR(2000),
    charges_json     TEXT          NOT NULL DEFAULT '[]',
    photo_ids        TEXT          NOT NULL DEFAULT '',
    recorded_by      UUID          NOT NULL,
    by_operations    BOOLEAN       NOT NULL DEFAULT FALSE,
    operations_reason VARCHAR(500),
    created_at       TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ   NOT NULL DEFAULT now(),
    UNIQUE (rental_id, version)
);
CREATE INDEX idx_rental_returns_org ON rental_returns (organization_id);

-- Photos of a return, stored like car documents (file on disk, metadata here).
CREATE TABLE rental_return_photos (
    id              UUID PRIMARY KEY,
    rental_id       UUID         NOT NULL REFERENCES rentals (id),
    organization_id UUID         NOT NULL,
    file_name       VARCHAR(200) NOT NULL,
    content_type    VARCHAR(60)  NOT NULL,
    size_bytes      BIGINT       NOT NULL,
    storage_key     VARCHAR(64)  NOT NULL,
    uploaded_by     UUID         NOT NULL,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX idx_rental_return_photos_rental ON rental_return_photos (rental_id);

-- Same tenant model as documents (V6): partner only its organizations, service/admin/customer as before.
DO $$
DECLARE
    t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['rental_returns', 'rental_return_photos']
    LOOP
        EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
        EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
        EXECUTE format('CREATE POLICY %I ON %I FOR SELECT USING (app_mode() <> ''partner'' OR organization_id = ANY (app_org_ids()))', t || '_read', t);
        EXECUTE format('CREATE POLICY %I ON %I FOR INSERT WITH CHECK (app_mode() IN (''service'', ''admin'') OR (app_mode() = ''partner'' AND organization_id = ANY (app_org_ids())))', t || '_insert', t);
        EXECUTE format('CREATE POLICY %I ON %I FOR UPDATE USING (app_mode() IN (''service'', ''admin'') OR (app_mode() = ''partner'' AND organization_id = ANY (app_org_ids()))) WITH CHECK (app_mode() IN (''service'', ''admin'') OR (app_mode() = ''partner'' AND organization_id = ANY (app_org_ids())))', t || '_update', t);
        EXECUTE format('GRANT SELECT, INSERT, UPDATE ON %I TO waylo_app', t);
    END LOOP;
END
$$;
