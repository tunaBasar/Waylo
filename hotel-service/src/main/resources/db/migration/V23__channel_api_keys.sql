-- D123 section 4.4: API keys for a channel connection, per organization.
-- The secret is never stored: only its SHA-256 (the secret is 32 random bytes, so a plain hash is enough) and a
-- public prefix to find the row. The secret is shown once when the key is created.

CREATE TABLE channel_api_keys (
    id               UUID PRIMARY KEY,
    organization_id  UUID NOT NULL,
    name             VARCHAR(80) NOT NULL,
    key_prefix       VARCHAR(24) NOT NULL UNIQUE,
    key_hash         CHAR(64) NOT NULL,
    permissions      VARCHAR(200) NOT NULL,
    created_by       UUID NOT NULL,
    created_at       TIMESTAMP NOT NULL DEFAULT NOW(),
    last_used_at     TIMESTAMP,
    revoked_at       TIMESTAMP,
    revoked_by       UUID
);

CREATE INDEX idx_channel_api_keys_org ON channel_api_keys (organization_id, created_at DESC);
CREATE INDEX idx_hotel_holds_hotel_updated ON hotel_holds (hotel_id, updated_at, id);

GRANT SELECT, INSERT, UPDATE, DELETE ON channel_api_keys TO waylo_app;

ALTER TABLE channel_api_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE channel_api_keys FORCE ROW LEVEL SECURITY;
-- Reading by prefix happens before the organization is known (public/service mode), like the other tables.
CREATE POLICY channel_api_keys_read ON channel_api_keys FOR SELECT
    USING (app_mode() <> 'partner' OR organization_id = ANY (app_org_ids()));
CREATE POLICY channel_api_keys_insert ON channel_api_keys FOR INSERT
    WITH CHECK (app_mode() IN ('service', 'admin') OR (app_mode() = 'partner' AND organization_id = ANY (app_org_ids())));
-- last_used_at and revoke are written in partner mode for the key's own organization.
CREATE POLICY channel_api_keys_update ON channel_api_keys FOR UPDATE
    USING (app_mode() IN ('service', 'admin') OR (app_mode() = 'partner' AND organization_id = ANY (app_org_ids())))
    WITH CHECK (app_mode() IN ('service', 'admin') OR (app_mode() = 'partner' AND organization_id = ANY (app_org_ids())));
