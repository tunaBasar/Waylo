-- BUS-COMPLIANCE-CONTRACT.md section 3: booking contact, KVKK consent time, disability flag per seat.
-- Existing rows keep NULL contact/consent (sold before the rule); new holds require them (HoldService).
ALTER TABLE bookings ADD COLUMN contact_phone VARCHAR(30);
ALTER TABLE bookings ADD COLUMN contact_email VARCHAR(200);
ALTER TABLE bookings ADD COLUMN kvkk_consent_at TIMESTAMPTZ;
ALTER TABLE tickets ADD COLUMN disabled BOOLEAN NOT NULL DEFAULT FALSE;

-- Section 4: per-company seat rule. No row = default (mixed neighbours not allowed, the previous platform rule).
CREATE TABLE organization_settings (
    organization_id                UUID PRIMARY KEY,
    allow_mixed_gender_neighbours  BOOLEAN     NOT NULL DEFAULT FALSE,
    created_at                     TIMESTAMPTZ NOT NULL,
    updated_at                     TIMESTAMPTZ NOT NULL,
    version                        BIGINT      NOT NULL DEFAULT 0
);

GRANT SELECT, INSERT, UPDATE, DELETE ON organization_settings TO waylo_app;

ALTER TABLE organization_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE organization_settings FORCE ROW LEVEL SECURITY;
CREATE POLICY organization_settings_read ON organization_settings FOR SELECT
    USING (app_mode() <> 'partner' OR organization_id = ANY (app_org_ids()));
CREATE POLICY organization_settings_insert ON organization_settings FOR INSERT
    WITH CHECK (app_mode() IN ('service', 'admin') OR (app_mode() = 'partner' AND organization_id = ANY (app_org_ids())));
CREATE POLICY organization_settings_update ON organization_settings FOR UPDATE
    USING (app_mode() IN ('service', 'admin') OR (app_mode() = 'partner' AND organization_id = ANY (app_org_ids())))
    WITH CHECK (app_mode() IN ('service', 'admin') OR (app_mode() = 'partner' AND organization_id = ANY (app_org_ids())));
CREATE POLICY organization_settings_delete ON organization_settings FOR DELETE
    USING (app_mode() IN ('service', 'admin') OR (app_mode() = 'partner' AND organization_id = ANY (app_org_ids())));
