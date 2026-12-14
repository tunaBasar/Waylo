-- V10: saved travellers "Yolcularım" (SAVED-TRAVELLERS-CONTRACT.md 1). At most 20 per customer (service rule).
-- Deleting the customer deletes them. birth_date may be empty: a bus passenger card (no birth date) can be saved too.
CREATE TABLE travellers (
    id               UUID         PRIMARY KEY,
    customer_id      UUID         NOT NULL REFERENCES customers (id) ON DELETE CASCADE,
    first_name       VARCHAR(80)  NOT NULL,
    last_name        VARCHAR(80)  NOT NULL,
    gender           VARCHAR(6),
    birth_date       DATE,
    nationality      CHAR(2)      NOT NULL DEFAULT 'TR',
    identity_type    VARCHAR(8),
    identity_number  VARCHAR(30),
    passport_country CHAR(2),
    passport_expiry  DATE,
    last_used_at     TIMESTAMPTZ,
    created_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    CONSTRAINT ck_travellers_gender CHECK (gender IS NULL OR gender IN ('MALE', 'FEMALE')),
    CONSTRAINT ck_travellers_identity_type CHECK (identity_type IS NULL OR identity_type IN ('TCKN', 'PASSPORT'))
);
CREATE INDEX idx_travellers_customer ON travellers (customer_id);
