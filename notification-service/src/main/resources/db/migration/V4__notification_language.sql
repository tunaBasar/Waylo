-- DECISIONS-3112 9.3: the language a customer notification was written in, so a retry and the mail layout (fixed texts,
-- lang attribute) use the same one. NULL = Turkish (company and operations mails, old rows).
ALTER TABLE notifications ADD COLUMN language VARCHAR(2);
