-- 1c (persona y2, 01.01.2027): facts of an accessible room type the hotel can tick, and the date of the hotel's last
-- amenity/accessibility edit ("Bilgiler otelin beyanıdır, son güncelleme <tarih>"). V27 (V25 own sales, V26 reviews).
INSERT INTO amenity_catalogue (code, group_code, level, name_tr, name_en, sort_order) VALUES
    ('roll_in_shower',     'ACCESSIBILITY', 'ROOM', 'Eşiksiz duş',                    'Roll-in shower',               655),
    ('shower_seat',        'ACCESSIBILITY', 'ROOM', 'Duşta oturak',                   'Shower seat',                  656),
    ('wide_bathroom_door', 'ACCESSIBILITY', 'ROOM', 'Banyo kapısı en az 80 cm',       'Bathroom door at least 80 cm', 657)
ON CONFLICT (code) DO NOTHING;

ALTER TABLE hotels ADD COLUMN IF NOT EXISTS amenities_updated_at TIMESTAMPTZ;
