-- D143 pets: the company's own pet rule, shown before buying. NULL = the company said nothing (the client then shows
-- nothing, no invented rule). Guide dogs are not pets and are never limited by this text.
ALTER TABLE organization_settings ADD COLUMN pet_rule VARCHAR(300);
