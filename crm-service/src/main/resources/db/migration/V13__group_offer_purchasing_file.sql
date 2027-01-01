-- V13 (COMPANY-CUSTOMERS-CONTRACT 1, D132): a group offer that fits into a purchasing file.
-- Request: optional invoice identity of the institution and counts per age group (old requests keep children_ages).
-- Offer: version number, hotel, transport, programme, included and excluded, terms, payment, contact and signing.
-- Line: accommodation tax rate (the unit price stays VAT and accommodation tax included).
-- Messages: questions and change wishes of the customer, answers and questions of operations ("Teyit istenen").
-- crm-service has no row level security: ownership is checked in code, as for support_cases.

ALTER TABLE group_requests ADD COLUMN billing_title      VARCHAR(200);
ALTER TABLE group_requests ADD COLUMN billing_tax_office VARCHAR(100);
ALTER TABLE group_requests ADD COLUMN billing_tax_number VARCHAR(11);
ALTER TABLE group_requests ADD COLUMN billing_phone      VARCHAR(20);
ALTER TABLE group_requests ADD COLUMN infants            INT;
ALTER TABLE group_requests ADD COLUMN kids_3_6           INT;
ALTER TABLE group_requests ADD COLUMN kids_7_12          INT;
ALTER TABLE group_requests ADD COLUMN kids_13_17         INT;
ALTER TABLE group_requests ADD COLUMN seniors            INT;
ALTER TABLE group_requests ADD COLUMN girls              INT;
ALTER TABLE group_requests ADD COLUMN boys               INT;
ALTER TABLE group_requests ADD COLUMN leaders            INT;
ALTER TABLE group_requests ADD CONSTRAINT ck_group_requests_tax_number CHECK (billing_tax_number IS NULL OR billing_tax_number ~ '^[0-9]{10,11}$');
ALTER TABLE group_requests ADD CONSTRAINT ck_group_requests_groups CHECK (
    COALESCE(infants, 0) >= 0 AND COALESCE(kids_3_6, 0) >= 0 AND COALESCE(kids_7_12, 0) >= 0 AND COALESCE(kids_13_17, 0) >= 0
    AND COALESCE(seniors, 0) >= 0 AND COALESCE(girls, 0) >= 0 AND COALESCE(boys, 0) >= 0 AND COALESCE(leaders, 0) >= 0);

ALTER TABLE group_offers ADD COLUMN version_no          INT NOT NULL DEFAULT 1;
ALTER TABLE group_offers ADD COLUMN hotel_name          VARCHAR(150);
ALTER TABLE group_offers ADD COLUMN hotel_stars         INT;
ALTER TABLE group_offers ADD COLUMN transport_company   VARCHAR(150);
ALTER TABLE group_offers ADD COLUMN programme           VARCHAR(4000);
ALTER TABLE group_offers ADD COLUMN included            VARCHAR(2000);
ALTER TABLE group_offers ADD COLUMN excluded            VARCHAR(2000);
ALTER TABLE group_offers ADD COLUMN cancellation_terms  VARCHAR(2000);
ALTER TABLE group_offers ADD COLUMN change_terms        VARCHAR(2000);
ALTER TABLE group_offers ADD COLUMN payment_methods     VARCHAR(40);
ALTER TABLE group_offers ADD COLUMN payment_terms       VARCHAR(1000);
ALTER TABLE group_offers ADD COLUMN contact_person      VARCHAR(200);
ALTER TABLE group_offers ADD COLUMN signing             VARCHAR(1000);
ALTER TABLE group_offers ADD CONSTRAINT ck_group_offers_stars CHECK (hotel_stars IS NULL OR hotel_stars BETWEEN 1 AND 5);
UPDATE group_offers o SET version_no = v.n
  FROM (SELECT id, ROW_NUMBER() OVER (PARTITION BY request_id ORDER BY created_at) AS n FROM group_offers) v
 WHERE v.id = o.id;
CREATE UNIQUE INDEX uq_group_offers_version ON group_offers (request_id, version_no);

ALTER TABLE group_offer_lines ADD COLUMN accommodation_tax_rate NUMERIC(5,2) NOT NULL DEFAULT 0;
ALTER TABLE group_offer_lines ADD CONSTRAINT ck_group_offer_lines_acc CHECK (accommodation_tax_rate >= 0 AND accommodation_tax_rate <= 100);

CREATE TABLE group_request_messages (
    id             UUID          PRIMARY KEY,
    request_id     UUID          NOT NULL REFERENCES group_requests (id) ON DELETE CASCADE,
    offer_id       UUID          REFERENCES group_offers (id) ON DELETE SET NULL,
    author_role    VARCHAR(10)   NOT NULL,
    author_user_id UUID          NOT NULL,
    kind           VARCHAR(12)   NOT NULL,
    body           VARCHAR(2000) NOT NULL,
    created_at     TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
    CONSTRAINT ck_group_messages_role CHECK (author_role IN ('CUSTOMER','OPERATIONS')),
    CONSTRAINT ck_group_messages_kind CHECK (kind IN ('QUESTION','CHANGE','ANSWER','OPS_QUESTION'))
);
CREATE INDEX idx_group_messages_request ON group_request_messages (request_id, created_at);
