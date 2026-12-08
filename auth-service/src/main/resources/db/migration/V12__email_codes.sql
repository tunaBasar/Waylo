-- D72 e-mail codes: 6-digit codes for VERIFY_EMAIL, RESET_PASSWORD and CHANGE_EMAIL.
-- Only the HMAC-SHA256 of the code is stored. One live row per user and purpose (older rows are deleted on issue).
CREATE TABLE email_codes (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    purpose VARCHAR(32) NOT NULL,
    code_hash VARCHAR(64) NOT NULL,
    attempts INT NOT NULL DEFAULT 0,
    expires_at TIMESTAMPTZ NOT NULL,
    consumed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX idx_email_codes_user_purpose ON email_codes(user_id, purpose, created_at DESC);
