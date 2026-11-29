-- V14: split bill (SPLIT-BILL-CONTRACT.md section 2). One split per order, one share per participant (the owner's
-- share included), one-time consent codes for paying someone else's share (stored only as a salted SHA-256 hash).
-- Customer data only, ownership is checked in code like orders (no RLS, see V12).

CREATE TABLE order_splits (
    order_id     UUID PRIMARY KEY REFERENCES orders (id),
    owner_id     UUID        NOT NULL,
    status       VARCHAR(20) NOT NULL,
    deadline_at  TIMESTAMPTZ NOT NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    completed_at TIMESTAMPTZ,
    version      BIGINT      NOT NULL DEFAULT 0,
    CONSTRAINT order_splits_status_chk CHECK (status IN ('OPEN', 'COMPLETED', 'EXPIRED', 'CANCELLED'))
);
CREATE INDEX idx_order_splits_open_deadline ON order_splits (deadline_at) WHERE status = 'OPEN';

CREATE TABLE order_split_shares (
    id                UUID PRIMARY KEY,
    order_id          UUID          NOT NULL REFERENCES order_splits (order_id),
    participant_id    UUID          NOT NULL,
    amount            NUMERIC(12, 2) NOT NULL,
    currency          CHAR(3)       NOT NULL,
    status            VARCHAR(20)   NOT NULL,
    payer_id          UUID,
    payment_intent_id UUID,
    paid_at           TIMESTAMPTZ,
    created_at        TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ   NOT NULL DEFAULT now(),
    CONSTRAINT order_split_shares_amount_chk CHECK (amount >= 0),
    CONSTRAINT order_split_shares_status_chk CHECK (status IN ('INVITED', 'ACCEPTED', 'DECLINED', 'PAID', 'REFUNDED'))
);
CREATE INDEX idx_order_split_shares_order ON order_split_shares (order_id);
CREATE INDEX idx_order_split_shares_participant ON order_split_shares (participant_id);

CREATE TABLE split_consent_codes (
    id         UUID PRIMARY KEY,
    share_id   UUID        NOT NULL REFERENCES order_split_shares (id),
    payer_id   UUID        NOT NULL,
    code_salt  VARCHAR(64) NOT NULL,
    code_hash  VARCHAR(64) NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    attempts   INT         NOT NULL DEFAULT 0,
    used_at    TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- one active (unused) code per share and payer
CREATE UNIQUE INDEX uq_split_consent_codes_active ON split_consent_codes (share_id, payer_id) WHERE used_at IS NULL;
