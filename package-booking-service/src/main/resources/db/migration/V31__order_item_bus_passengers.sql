-- PERSONA-FIXES-CONTRACT 6.4: passenger names and seats of a BUS item for the confirmation e-mail, JSON
-- [{"name": "Ad Soyad", "seat": "12"}]. Never an identity number, gender or phone. Old rows stay NULL.
-- order_items RLS (V12) needs no change for a nullable column.
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS bus_passengers_json TEXT NULL;
