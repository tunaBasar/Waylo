-- D123 section 5 (answer 4f): fixed amenity catalogue, amenities per hotel and per room type, three accessibility numbers.
-- The catalogue is platform-global and read-only for the application (no row level security, like processed_events).
-- The chosen codes live as text[] on hotels and room_types, so the existing RLS policies of both tables cover them.
-- The search filter "has all of these codes" is `amenity_codes @> ARRAY[...]`, served by the GIN indexes below.
CREATE TABLE amenity_catalogue (
    code        VARCHAR(40)  PRIMARY KEY,
    group_code  VARCHAR(20)  NOT NULL CHECK (group_code IN ('GENERAL', 'POOL_WELLNESS', 'FAMILY', 'ROOM', 'FOOD', 'BUSINESS', 'ACCESSIBILITY')),
    level       VARCHAR(10)  NOT NULL CHECK (level IN ('HOTEL', 'ROOM')),
    name_tr     VARCHAR(80)  NOT NULL,
    name_en     VARCHAR(80)  NOT NULL,
    sort_order  INT          NOT NULL
);
GRANT SELECT ON amenity_catalogue TO waylo_app;

INSERT INTO amenity_catalogue (code, group_code, level, name_tr, name_en, sort_order) VALUES
    ('free_wifi',          'GENERAL',       'HOTEL', 'Ücretsiz Wi-Fi',              'Free Wi-Fi',                 10),
    ('parking',            'GENERAL',       'HOTEL', 'Otopark',                     'Parking',                    20),
    ('airport_shuttle',    'GENERAL',       'HOTEL', 'Havalimanı servisi',          'Airport shuttle',            30),
    ('reception_24h',      'GENERAL',       'HOTEL', '24 saat açık resepsiyon',     '24-hour front desk',         40),
    ('pets_allowed',       'GENERAL',       'HOTEL', 'Evcil hayvan kabul edilir',   'Pets allowed',               50),
    ('private_beach',      'GENERAL',       'HOTEL', 'Özel plaj',                   'Private beach',              60),
    ('laundry',            'GENERAL',       'HOTEL', 'Çamaşır hizmeti',             'Laundry service',            70),
    ('outdoor_pool',       'POOL_WELLNESS', 'HOTEL', 'Açık havuz',                  'Outdoor pool',              110),
    ('indoor_pool',        'POOL_WELLNESS', 'HOTEL', 'Kapalı havuz',                'Indoor pool',               120),
    ('thermal_spa',        'POOL_WELLNESS', 'HOTEL', 'Kaplıca (termal)',            'Thermal spa',               130),
    ('spa',                'POOL_WELLNESS', 'HOTEL', 'Spa',                         'Spa',                       140),
    ('hammam',             'POOL_WELLNESS', 'HOTEL', 'Hamam',                       'Turkish bath',              150),
    ('sauna',              'POOL_WELLNESS', 'HOTEL', 'Sauna',                       'Sauna',                     160),
    ('fitness',            'POOL_WELLNESS', 'HOTEL', 'Fitness merkezi',             'Fitness centre',            170),
    ('kids_club',          'FAMILY',        'HOTEL', 'Çocuk kulübü',                'Kids'' club',               210),
    ('kids_pool',          'FAMILY',        'HOTEL', 'Çocuk havuzu',                'Children''s pool',          220),
    ('playground',         'FAMILY',        'HOTEL', 'Oyun alanı',                  'Playground',                230),
    ('babysitting',        'FAMILY',        'HOTEL', 'Çocuk bakım hizmeti',         'Babysitting',               240),
    ('baby_cot',           'FAMILY',        'HOTEL', 'Bebek yatağı',                'Baby cot',                  250),
    ('air_conditioning',   'ROOM',          'ROOM',  'Klima',                       'Air conditioning',          310),
    ('balcony',            'ROOM',          'ROOM',  'Balkon',                      'Balcony',                   320),
    ('sea_view',           'ROOM',          'ROOM',  'Deniz manzarası',             'Sea view',                  330),
    ('kitchenette',        'ROOM',          'ROOM',  'Mini mutfak',                 'Kitchenette',               340),
    ('minibar',            'ROOM',          'ROOM',  'Minibar',                     'Minibar',                   350),
    ('in_room_safe',       'ROOM',          'ROOM',  'Oda kasası',                  'In-room safe',              360),
    ('bathtub',            'ROOM',          'ROOM',  'Küvet',                       'Bathtub',                   370),
    ('family_room',        'ROOM',          'ROOM',  'Aile odası',                  'Family room',               380),
    ('work_desk',          'ROOM',          'ROOM',  'Çalışma masası',              'Work desk',                 390),
    ('restaurant',         'FOOD',          'HOTEL', 'Restoran',                    'Restaurant',                410),
    ('bar',                'FOOD',          'HOTEL', 'Bar',                         'Bar',                       420),
    ('room_service',       'FOOD',          'HOTEL', 'Oda servisi',                 'Room service',              430),
    ('vegetarian_menu',    'FOOD',          'HOTEL', 'Vejetaryen menü',             'Vegetarian menu',           440),
    ('meeting_room',       'BUSINESS',      'HOTEL', 'Toplantı salonu',             'Meeting room',              510),
    ('business_centre',    'BUSINESS',      'HOTEL', 'İş merkezi',                  'Business centre',           520),
    ('step_free_entrance', 'ACCESSIBILITY', 'HOTEL', 'Basamaksız giriş',            'Step-free entrance',        610),
    ('ramp',               'ACCESSIBILITY', 'HOTEL', 'Rampa',                       'Ramp',                      620),
    ('elevator',           'ACCESSIBILITY', 'HOTEL', 'Asansör',                     'Lift',                      630),
    ('accessible_room',    'ACCESSIBILITY', 'ROOM',  'Engelli odası',               'Accessible room',           640),
    ('grab_bar_bathroom',  'ACCESSIBILITY', 'ROOM',  'Tutunma barlı banyo',         'Bathroom with grab bars',   650),
    ('accessible_parking', 'ACCESSIBILITY', 'HOTEL', 'Engelli otoparkı',            'Accessible parking',        660),
    ('braille_signage',    'ACCESSIBILITY', 'HOTEL', 'Kabartma yazı',               'Braille signage',           670),
    ('hearing_loop',       'ACCESSIBILITY', 'HOTEL', 'İşitme döngüsü',              'Hearing loop',              680),
    ('guide_dog_welcome',  'ACCESSIBILITY', 'HOTEL', 'Rehber köpek kabul edilir',   'Guide dogs welcome',        690),
    ('visual_alarm',       'ACCESSIBILITY', 'HOTEL', 'Işıklı uyarı',                'Visual alarm',              700);

ALTER TABLE hotels ADD COLUMN amenity_codes TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE hotels ADD COLUMN accessible_rooms INT CHECK (accessible_rooms IS NULL OR accessible_rooms BETWEEN 0 AND 10000);
ALTER TABLE hotels ADD COLUMN narrowest_door_cm INT CHECK (narrowest_door_cm IS NULL OR narrowest_door_cm BETWEEN 30 AND 300);
ALTER TABLE hotels ADD COLUMN entrance_steps INT CHECK (entrance_steps IS NULL OR entrance_steps BETWEEN 0 AND 100);
ALTER TABLE room_types ADD COLUMN amenity_codes TEXT[] NOT NULL DEFAULT '{}';

CREATE INDEX idx_hotels_amenity_codes ON hotels USING GIN (amenity_codes);
CREATE INDEX idx_room_types_amenity_codes ON room_types USING GIN (amenity_codes);
