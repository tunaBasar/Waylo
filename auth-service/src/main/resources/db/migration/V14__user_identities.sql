-- GOOGLE-SIGNIN-CONTRACT.md 1.2: users that sign in with Google may have no password (they can set one through
-- "Şifremi unuttum"), and every linked external identity is kept in its own table.
ALTER TABLE users ALTER COLUMN password DROP NOT NULL;

CREATE TABLE user_identities (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id       UUID         NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    provider      VARCHAR(30)  NOT NULL,
    subject       VARCHAR(255) NOT NULL,
    email_at_link VARCHAR(255) NOT NULL,
    created_at    TIMESTAMP    NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_user_identities_subject UNIQUE (provider, subject),
    CONSTRAINT uq_user_identities_user_provider UNIQUE (user_id, provider)
);

CREATE INDEX idx_user_identities_user ON user_identities (user_id);
