-- V12 (DECISIONS-3112-CONTRACT 7.2 to 7.4): group requests, offers and the passenger list.
-- A group request belongs to the signed-in customer who sent it. Operations (ADMIN) move it through
-- NEW -> IN_REVIEW -> OFFERED -> ACCEPTED | DECLINED | EXPIRED, and CLOSED from any state. An offer moves no money.
-- crm-service has no row level security (customer ownership is checked in code, as for support_cases).

CREATE TABLE group_requests (
    id                UUID          PRIMARY KEY,
    customer_id       UUID          NOT NULL,
    status            VARCHAR(12)   NOT NULL DEFAULT 'NEW',
    organization_kind VARCHAR(12)   NOT NULL,
    organization_name VARCHAR(150)  NOT NULL,
    needs             VARCHAR(60)   NOT NULL,
    origin            VARCHAR(100),
    destination       VARCHAR(100)  NOT NULL,
    start_date        DATE          NOT NULL,
    end_date          DATE          NOT NULL,
    flexibility       VARCHAR(10)   NOT NULL DEFAULT 'EXACT',
    adults            INT           NOT NULL,
    children_ages     VARCHAR(120),
    wheelchair_users  INT           NOT NULL DEFAULT 0,
    special_needs     VARCHAR(1000),
    rooms             INT,
    budget            VARCHAR(100),
    note              VARCHAR(2000),
    contact_name      VARCHAR(120)  NOT NULL,
    contact_phone     VARCHAR(20)   NOT NULL,
    contact_email     VARCHAR(254)  NOT NULL,
    internal_note     VARCHAR(4000),
    created_at        TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
    updated_at        TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
    version           BIGINT        NOT NULL DEFAULT 0,
    CONSTRAINT ck_group_requests_status CHECK (status IN ('NEW','IN_REVIEW','OFFERED','ACCEPTED','DECLINED','EXPIRED','CLOSED')),
    CONSTRAINT ck_group_requests_kind CHECK (organization_kind IN ('COMPANY','SCHOOL','ASSOCIATION','PUBLIC','SPORTS','FAMILY','OTHER')),
    CONSTRAINT ck_group_requests_flex CHECK (flexibility IN ('EXACT','FEW_DAYS','FLEXIBLE')),
    CONSTRAINT ck_group_requests_dates CHECK (end_date >= start_date),
    CONSTRAINT ck_group_requests_people CHECK (adults >= 1 AND wheelchair_users >= 0)
);
CREATE INDEX idx_group_requests_customer ON group_requests (customer_id, created_at DESC);
CREATE INDEX idx_group_requests_status ON group_requests (status, created_at DESC);

-- One offer per sending; a new offer replaces the open one (SUPERSEDED). Amounts are VAT included, in TRY.
CREATE TABLE group_offers (
    id           UUID           PRIMARY KEY,
    request_id   UUID           NOT NULL REFERENCES group_requests (id) ON DELETE CASCADE,
    status       VARCHAR(12)    NOT NULL DEFAULT 'SENT',
    total        NUMERIC(14,2)  NOT NULL,
    currency     CHAR(3)        NOT NULL DEFAULT 'TRY',
    valid_until  DATE           NOT NULL,
    conditions   VARCHAR(4000),
    created_by   UUID           NOT NULL,
    created_at   TIMESTAMPTZ    NOT NULL DEFAULT NOW(),
    decided_at   TIMESTAMPTZ,
    CONSTRAINT ck_group_offers_status CHECK (status IN ('SENT','ACCEPTED','DECLINED','EXPIRED','SUPERSEDED')),
    CONSTRAINT ck_group_offers_total CHECK (total >= 0)
);
CREATE INDEX idx_group_offers_request ON group_offers (request_id, created_at DESC);

CREATE TABLE group_offer_lines (
    id          UUID           PRIMARY KEY,
    offer_id    UUID           NOT NULL REFERENCES group_offers (id) ON DELETE CASCADE,
    position    INT            NOT NULL,
    description VARCHAR(300)   NOT NULL,
    quantity    INT            NOT NULL,
    unit_price  NUMERIC(14,2)  NOT NULL,
    vat_rate    NUMERIC(5,2)   NOT NULL,
    CONSTRAINT ck_group_offer_lines CHECK (quantity >= 1 AND unit_price >= 0 AND vat_rate >= 0 AND vat_rate <= 100)
);
CREATE INDEX idx_group_offer_lines_offer ON group_offer_lines (offer_id, position);

-- Passenger list of an accepted request: each row is one AES-256-GCM ciphertext (name, birth date, gender, identity);
-- nothing is kept in clear, screens mask after decrypting. delete_after = last travel day + 30 days (deletion job).
CREATE TABLE group_passengers (
    id            UUID         PRIMARY KEY,
    request_id    UUID         NOT NULL REFERENCES group_requests (id) ON DELETE CASCADE,
    position      INT          NOT NULL,
    payload_enc   TEXT         NOT NULL,
    delete_after  DATE         NOT NULL,
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_group_passengers_request ON group_passengers (request_id, position);
CREATE INDEX idx_group_passengers_delete ON group_passengers (delete_after);
