-- D135 (y9): the public review shows "Ayşe K." and "Doğrulanmış konaklama". Only the shown form is stored, made by the
-- server from the guest name of the order item (never the full name); NULL = old review or "Adımı gösterme" ("Waylo
-- misafiri"). Cleared when the customer closes the account (auth-events USER_DELETED).
ALTER TABLE hotel_reviews ADD COLUMN IF NOT EXISTS reviewer_name VARCHAR(40);
