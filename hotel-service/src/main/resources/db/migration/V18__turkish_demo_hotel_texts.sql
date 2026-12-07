-- The demo hotel texts customers read are stored with their Turkish spelling, like the names of V17 and the
-- province names of V15. Only hotels.address / hotels.description, room_types.name and rate_plans.name change,
-- and only for rows whose value equals the old ASCII text exactly: every other row (other organisations,
-- test data such as 'UI double', 'UI flex', 'desc here') is left alone. No publication status, content version,
-- revision or audit row is touched.
-- Flyway runs as the table owner (a superuser, RLS is not applied to it); service mode is set anyway so the
-- UPDATEs are never filtered out by the row level security policies of V9.
SELECT set_config('app.mode', 'service', true);

UPDATE hotels h
SET address = n.new_address
FROM (VALUES
    ('Beyoglu, Istiklal Caddesi 42',      'Beyoğlu, İstiklal Caddesi 42'),
    ('Kaleici, Hesapci Sokak 8',          'Kaleiçi, Hesapçı Sokak 8'),
    ('Kizilay, Ataturk Bulvari 120',      'Kızılay, Atatürk Bulvarı 120'),
    ('Goreme, Muze Yolu 3',               'Göreme, Müze Yolu 3'),
    ('Uzungol Mahallesi, Gol Kenari 1',   'Uzungöl Mahallesi, Göl Kenarı 1')
) AS n(old_address, new_address)
WHERE h.address = n.old_address;

UPDATE hotels h
SET description = n.new_description
FROM (VALUES
    ('Bogaz manzarali luks otel, spa ve havuzlu', 'Boğaz manzaralı lüks otel, spa ve havuzlu'),
    ('Tarihi yarimadada butik suit otel',         'Tarihi yarımadada butik suit otel'),
    ('Tarihi Kaleici''de butik otel',             'Tarihi Kaleiçi''nde butik otel'),
    ('Ege kiyisinda her sey dahil resort',        'Ege kıyısında her şey dahil resort'),
    ('Sehir merkezinde is oteli',                 'Şehir merkezinde iş oteli'),
    ('Peri bacalari manzarali magara otel',       'Peri bacaları manzaralı mağara otel'),
    ('Gol kenarinda huzurlu dagevi',              'Göl kenarında huzurlu dağevi'),
    ('Louvre yakininda sik otel',                 'Louvre yakınında şık otel'),
    ('Tower Bridge manzarali',                    'Tower Bridge manzaralı'),
    ('Plaj ve marina manzarali',                  'Plaj ve marina manzaralı')
) AS n(old_description, new_description)
WHERE h.description = n.old_description;

UPDATE room_types r
SET name = n.new_name
FROM (VALUES
    ('Aile odasi',                    'Aile odası'),
    ('Deluxe Cift Kisilik',           'Deluxe Çift Kişilik'),
    ('Deniz manzarali cift kisilik',  'Deniz manzaralı çift kişilik')
) AS n(old_name, new_name)
WHERE r.name = n.old_name;

UPDATE rate_plans p
SET name = n.new_name
FROM (VALUES
    ('Kahvalti dahil, esnek iptal', 'Kahvaltı dahil, esnek iptal'),
    ('Kahvalti dahil, esnek',       'Kahvaltı dahil, esnek'),
    ('Esnek, kahvalti dahil',       'Esnek, kahvaltı dahil'),
    ('Kahvalti',                    'Kahvaltı')
) AS n(old_name, new_name)
WHERE p.name = n.old_name;
