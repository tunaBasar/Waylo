-- FLIGHT-AGENT-CONTRACT.md section 1.1: platform service fee per passenger per flight leg (agent model, D81).
-- One row per vertical (only FLIGHT today), default 49,00 TL, on. Every change is kept in service_fee_changes.
CREATE TABLE service_fees (
    vertical    VARCHAR(20)   PRIMARY KEY CHECK (vertical IN ('FLIGHT')),
    amount      NUMERIC(12,2) NOT NULL CHECK (amount >= 0),
    currency    VARCHAR(3)    NOT NULL DEFAULT 'TRY',
    enabled     BOOLEAN       NOT NULL,
    updated_by  VARCHAR(100),
    updated_at  TIMESTAMPTZ   NOT NULL DEFAULT now()
);

CREATE TABLE service_fee_changes (
    id          UUID          PRIMARY KEY,
    vertical    VARCHAR(20)   NOT NULL,
    old_amount  NUMERIC(12,2),
    new_amount  NUMERIC(12,2) NOT NULL,
    old_enabled BOOLEAN,
    new_enabled BOOLEAN       NOT NULL,
    changed_by  VARCHAR(100),
    changed_at  TIMESTAMPTZ   NOT NULL DEFAULT now()
);

INSERT INTO service_fees (vertical, amount, currency, enabled, updated_by) VALUES ('FLIGHT', 49.00, 'TRY', TRUE, 'V5 default');
