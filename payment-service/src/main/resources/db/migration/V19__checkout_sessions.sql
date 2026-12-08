-- IYZICO-CONTRACT.md 3.2 and 3.3: hosted checkout sessions and the PROCESSING intent status (fraud review).
ALTER TABLE payment_intents DROP CONSTRAINT chk_payment_intent_status;
ALTER TABLE payment_intents ADD CONSTRAINT chk_payment_intent_status CHECK (status IN
    ('REQUIRES_PAYMENT','PROCESSING','AUTHORIZED','PARTIALLY_RELEASED','RELEASED','REFUNDED',
     'PARTIALLY_REFUNDED','FAILED','CANCELLED'));
-- iyzico fee of the capture (iyziCommissionRateAmount + iyziCommissionFee), shown in the admin reconciliation view (5)
ALTER TABLE payment_intents ADD COLUMN provider_fee_amount NUMERIC(12,2);
-- iyzico errorMessage of a failed hosted payment (already Turkish with locale tr), shown to the customer
ALTER TABLE payment_intents ADD COLUMN failure_message VARCHAR(500);

CREATE TABLE payment_checkout_sessions (
    id              UUID PRIMARY KEY,                -- = iyzico conversationId
    intent_id       UUID NOT NULL REFERENCES payment_intents (id),
    provider        VARCHAR(20) NOT NULL,
    provider_token  VARCHAR(200) UNIQUE,
    client          VARCHAR(8) NOT NULL,
    return_url      VARCHAR(500) NOT NULL,
    status          VARCHAR(12) NOT NULL,
    failure_code    VARCHAR(100),
    basket_json     TEXT NOT NULL,                   -- the basket sent, checked against the provider's answer (3.3)
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at      TIMESTAMPTZ NOT NULL,
    completed_at    TIMESTAMPTZ,
    CONSTRAINT chk_checkout_client CHECK (client IN ('WEB','MOBILE')),
    CONSTRAINT chk_checkout_status CHECK (status IN ('OPEN','COMPLETED','FAILED','EXPIRED','SUPERSEDED'))
);
CREATE INDEX idx_checkout_sessions_intent ON payment_checkout_sessions (intent_id);
CREATE INDEX idx_checkout_sessions_open ON payment_checkout_sessions (status, created_at) WHERE status = 'OPEN';
