-- V14 (D134): the car return dispute case file.
-- A message is MESSAGE (normal), COMPANY_QUESTION (Waylo asks the company, the customer sees it) or COMPANY_ANSWER.
-- internal = true: a remark of the Waylo employee, seen by Waylo only (never by the customer or the company).
ALTER TABLE support_messages ADD COLUMN kind VARCHAR(20) NOT NULL DEFAULT 'MESSAGE';
ALTER TABLE support_messages ADD COLUMN internal BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE support_messages ADD CONSTRAINT chk_support_message_kind
    CHECK (kind IN ('MESSAGE','COMPANY_QUESTION','COMPANY_ANSWER'));

-- The company owes an answer since company_asked_at (null: nobody waits for the company).
ALTER TABLE support_cases ADD COLUMN company_asked_at TIMESTAMPTZ;
-- Outcome of a dispute, information only: Waylo moves no money.
ALTER TABLE support_cases ADD COLUMN outcome VARCHAR(20);
ALTER TABLE support_cases ADD COLUMN outcome_amount NUMERIC(12,2);
ALTER TABLE support_cases ADD COLUMN outcome_currency VARCHAR(3);
ALTER TABLE support_cases ADD COLUMN outcome_reason VARCHAR(1000);
ALTER TABLE support_cases ADD COLUMN outcome_at TIMESTAMPTZ;
ALTER TABLE support_cases ADD COLUMN outcome_by UUID;
ALTER TABLE support_cases ADD CONSTRAINT chk_support_case_outcome
    CHECK (outcome IS NULL OR outcome IN ('CUSTOMER_RIGHT','COMPANY_RIGHT','SETTLED'));

CREATE TABLE support_message_photos (
    id UUID PRIMARY KEY,
    case_id UUID NOT NULL REFERENCES support_cases(id),
    message_id UUID REFERENCES support_messages(id),
    uploaded_by UUID NOT NULL,
    file_name VARCHAR(200) NOT NULL,
    content_type VARCHAR(50) NOT NULL,
    size_bytes BIGINT NOT NULL,
    data BYTEA NOT NULL,
    created_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX idx_support_message_photos_case ON support_message_photos (case_id);
CREATE INDEX idx_support_cases_dispute_open ON support_cases (created_at) WHERE outcome IS NULL AND status <> 'CLOSED';
