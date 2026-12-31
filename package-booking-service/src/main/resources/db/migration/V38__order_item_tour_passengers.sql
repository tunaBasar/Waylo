-- DECISIONS-3112-CONTRACT 8.3: names of the travellers of a TOUR item for the mail and the order page, JSON
-- [{"name": "Ad Soyad", "type": "ADULT"|"CHILD"}]. Never an identity number, birth date or phone. Old rows stay NULL.
-- order_items RLS (V12) needs no change for a nullable column; order_items.vertical has no CHECK list.
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS tour_passengers_json TEXT NULL;
