-- BUS-COMPLIANCE-CONTRACT.md section 2.1: authorization type and number on TRANSPORT_AUTHORIZATION documents.
-- Existing rows stay NULL: a transport authorization without a D1/B1 type no longer makes the company sellable,
-- the seed scripts upload a typed one again.
ALTER TABLE documents ADD COLUMN authorization_type VARCHAR(2);
ALTER TABLE documents ADD COLUMN authorization_number VARCHAR(100);
ALTER TABLE documents ADD CONSTRAINT chk_documents_authorization_type
    CHECK (authorization_type IS NULL OR authorization_type IN ('D1', 'B1', 'D2', 'B2'));

-- Section 1: agent identity (Waylo as passenger-transport agent), one row, ADMIN managed, platform-global (no RLS).
-- No row is inserted here: production gets the real values from an admin, dev and demo from the seed scripts.
CREATE TABLE agent_profile (
    id                  SMALLINT PRIMARY KEY CHECK (id = 1),
    trade_name          VARCHAR(200),
    address             VARCHAR(500),
    authorization_number VARCHAR(100),
    tax_office          VARCHAR(100),
    tax_number          VARCHAR(20),
    mersis_number       VARCHAR(20),
    phone               VARCHAR(30),
    email               VARCHAR(200),
    updated_by          UUID,
    created_at          TIMESTAMPTZ NOT NULL,
    updated_at          TIMESTAMPTZ NOT NULL,
    version             BIGINT      NOT NULL DEFAULT 0
);

GRANT SELECT, INSERT, UPDATE, DELETE ON agent_profile TO waylo_app;
