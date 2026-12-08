-- IYZICO-CONTRACT.md 2.1: "Ödeme alma bilgileri" of an organisation, the data an iyzico sub-merchant is created from.
-- identity_number holds AES-GCM ciphertext only (same key as the IBAN), identity_last4 is what screens show.
-- tax_number (VKN) is stored as ciphertext too, tax_number_last4 is shown. The provider key stays in supplier_payout_accounts.
CREATE TABLE payout_profiles (
    id                     UUID PRIMARY KEY,
    organization_id        UUID NOT NULL UNIQUE,
    legal_form             VARCHAR(32) NOT NULL,
    legal_title            VARCHAR(200) NOT NULL,
    contact_first_name     VARCHAR(100) NOT NULL,
    contact_last_name      VARCHAR(100) NOT NULL,
    identity_ciphertext    TEXT NOT NULL,
    identity_last4         CHAR(4) NOT NULL,
    tax_office             VARCHAR(100),
    tax_number_ciphertext  TEXT,
    tax_number_last4       CHAR(4),
    address                VARCHAR(255) NOT NULL,
    city                   VARCHAR(100) NOT NULL,
    email                  VARCHAR(200) NOT NULL,
    gsm_number             VARCHAR(16) NOT NULL,
    withholding_status     VARCHAR(8) NOT NULL DEFAULT 'WITHHOLD',
    exemption_reason       VARCHAR(500),
    exemption_document_id  UUID,
    status                 VARCHAR(16) NOT NULL,
    reject_reason          VARCHAR(500),
    last_sync_error        VARCHAR(500),
    reviewed_by            UUID,
    reviewed_at            TIMESTAMPTZ,
    version                BIGINT NOT NULL DEFAULT 0,
    created_by             UUID NOT NULL,
    updated_by             UUID NOT NULL,
    created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_payout_profile_form CHECK (legal_form IN ('PERSONAL','PRIVATE_COMPANY','LIMITED_OR_JOINT_STOCK_COMPANY')),
    CONSTRAINT chk_payout_profile_status CHECK (status IN ('DRAFT','SUBMITTED','ACTIVE','REJECTED','SYNC_FAILED')),
    CONSTRAINT chk_payout_profile_withholding CHECK (withholding_status IN ('WITHHOLD','EXEMPT')),
    CONSTRAINT chk_payout_profile_ltd_vkn CHECK (legal_form <> 'LIMITED_OR_JOINT_STOCK_COMPANY' OR tax_number_ciphertext IS NOT NULL),
    CONSTRAINT chk_payout_profile_address CHECK (char_length(address) BETWEEN 5 AND 255)
);
CREATE INDEX idx_payout_profiles_status ON payout_profiles (status, updated_at);
