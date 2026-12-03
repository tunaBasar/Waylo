-- Partner onboarding (PARTNER-ONBOARDING-CONTRACT sec. 1): tax certificate per organization, tourism operation
-- certificate per hotel. Records, never cascaded away. Same shape as the car and bus documents tables.
CREATE TABLE hotel_documents (
    id              UUID PRIMARY KEY,
    organization_id UUID         NOT NULL,
    hotel_id        UUID         REFERENCES hotels(id),
    type            VARCHAR(40)  NOT NULL CHECK (type IN ('TAX_CERTIFICATE', 'TOURISM_CERTIFICATE')),
    document_number VARCHAR(100) NOT NULL,
    valid_until     DATE,
    status          VARCHAR(20)  NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
    reject_reason   TEXT,
    reviewed_by     UUID,
    reviewed_at     TIMESTAMPTZ,
    file_name       VARCHAR(255) NOT NULL,
    content_type    VARCHAR(100) NOT NULL,
    size_bytes      BIGINT       NOT NULL,
    storage_key     VARCHAR(64)  NOT NULL UNIQUE,
    uploaded_by     UUID         NOT NULL,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT chk_hotel_documents_level CHECK ((type = 'TAX_CERTIFICATE') = (hotel_id IS NULL))
);

CREATE INDEX idx_hotel_documents_org    ON hotel_documents (organization_id);
CREATE INDEX idx_hotel_documents_hotel  ON hotel_documents (hotel_id);
CREATE INDEX idx_hotel_documents_status ON hotel_documents (status, created_at);

GRANT SELECT, INSERT, UPDATE, DELETE ON hotel_documents TO waylo_app;

-- RLS (V9 helpers reused). Partner: own organizations, insert only as PENDING, never update (review is admin only).
-- Public: only APPROVED tourism certificates, so the public certificate number can be read (the service returns
-- the number and nothing else).
ALTER TABLE hotel_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE hotel_documents FORCE  ROW LEVEL SECURITY;
CREATE POLICY hdoc_read ON hotel_documents FOR SELECT
    USING (app_mode() IN ('service','admin')
           OR (app_mode() = 'partner' AND organization_id = ANY (app_org_ids()))
           OR (app_mode() = 'public' AND type = 'TOURISM_CERTIFICATE' AND status = 'APPROVED'));
CREATE POLICY hdoc_insert ON hotel_documents FOR INSERT
    WITH CHECK (app_mode() IN ('service','admin')
                OR (app_mode() = 'partner' AND organization_id = ANY (app_org_ids()) AND status = 'PENDING'));
CREATE POLICY hdoc_update ON hotel_documents FOR UPDATE
    USING      (app_mode() IN ('service','admin'))
    WITH CHECK (app_mode() IN ('service','admin'));
