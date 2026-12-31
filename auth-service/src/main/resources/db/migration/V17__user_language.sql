-- DECISIONS-3112 9.3: the language of the account for customer mails and pushes.
-- NULL = never chosen (mails go out in Turkish). Only 'tr' and 'en' exist.
ALTER TABLE users ADD COLUMN language VARCHAR(2);
ALTER TABLE users ADD CONSTRAINT chk_users_language CHECK (language IS NULL OR language IN ('tr', 'en'));
