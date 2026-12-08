-- D73 remember me: the lifetime choice lives on the refresh-token family (copied to every row of the family).
-- Existing rows keep their expiry and count as "remember me".
ALTER TABLE refresh_tokens ADD COLUMN remember_me BOOLEAN NOT NULL DEFAULT TRUE;
