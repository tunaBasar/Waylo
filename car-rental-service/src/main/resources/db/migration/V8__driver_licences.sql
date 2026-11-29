-- Driving licence of a customer (DRIVER-LICENCE-CONTRACT.md section 1). One record per user; a new upload replaces
-- the record and its files. No licence number is stored (data minimisation). Not tenant owned: no RLS.
CREATE TABLE driver_licences (
    id                 UUID PRIMARY KEY,
    user_id            UUID         NOT NULL UNIQUE,
    full_name          VARCHAR(200) NOT NULL,
    licence_class      VARCHAR(8)   NOT NULL,
    birth_date         DATE         NOT NULL,
    issue_date         DATE         NOT NULL,
    expiry_date        DATE         NOT NULL,
    front_storage_key  VARCHAR(64)  NOT NULL,
    front_content_type VARCHAR(60)  NOT NULL,
    back_storage_key   VARCHAR(64)  NOT NULL,
    back_content_type  VARCHAR(60)  NOT NULL,
    status             VARCHAR(16)  NOT NULL,
    reject_reason      VARCHAR(500),
    reviewed_by        UUID,
    reviewed_at        TIMESTAMPTZ,
    created_at         TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at         TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX idx_driver_licences_status ON driver_licences (status);

GRANT SELECT, INSERT, UPDATE, DELETE ON driver_licences TO waylo_app;
