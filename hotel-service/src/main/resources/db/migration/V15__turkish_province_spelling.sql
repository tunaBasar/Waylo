-- Province names are stored in their Turkish spelling ("Istanbul" -> "İstanbul"). Only hotels.city changes:
-- no publication status, content version, revision or audit row is touched. Districts and foreign cities
-- (Bodrum, Göreme, Dubai, ...) do not match a province and stay as they are.
-- Flyway runs as the table owner (a superuser, RLS is not applied to it); service mode is set anyway so the
-- UPDATE is never filtered out by the row level security policies of V9.
SELECT set_config('app.mode', 'service', true);

UPDATE hotels h
SET city = p.name
FROM (VALUES
    ('Adana'), ('Adıyaman'), ('Afyonkarahisar'), ('Ağrı'), ('Aksaray'), ('Amasya'), ('Ankara'), ('Antalya'),
    ('Ardahan'), ('Artvin'), ('Aydın'), ('Balıkesir'), ('Bartın'), ('Batman'), ('Bayburt'), ('Bilecik'),
    ('Bingöl'), ('Bitlis'), ('Bolu'), ('Burdur'), ('Bursa'), ('Çanakkale'), ('Çankırı'), ('Çorum'), ('Denizli'),
    ('Diyarbakır'), ('Düzce'), ('Edirne'), ('Elazığ'), ('Erzincan'), ('Erzurum'), ('Eskişehir'), ('Gaziantep'),
    ('Giresun'), ('Gümüşhane'), ('Hakkari'), ('Hatay'), ('Iğdır'), ('Isparta'), ('İstanbul'), ('İzmir'),
    ('Kahramanmaraş'), ('Karabük'), ('Karaman'), ('Kars'), ('Kastamonu'), ('Kayseri'), ('Kilis'), ('Kırıkkale'),
    ('Kırklareli'), ('Kırşehir'), ('Kocaeli'), ('Konya'), ('Kütahya'), ('Malatya'), ('Manisa'), ('Mardin'),
    ('Mersin'), ('Muğla'), ('Muş'), ('Nevşehir'), ('Niğde'), ('Ordu'), ('Osmaniye'), ('Rize'), ('Sakarya'),
    ('Samsun'), ('Şanlıurfa'), ('Siirt'), ('Sinop'), ('Şırnak'), ('Sivas'), ('Tekirdağ'), ('Tokat'), ('Trabzon'),
    ('Tunceli'), ('Uşak'), ('Van'), ('Yalova'), ('Yozgat'), ('Zonguldak')
) AS p(name)
WHERE lower(translate(btrim(h.city), 'İIıŞşĞğÜüÖöÇç', 'iiissgguuoocc'))
      = lower(translate(p.name, 'İIıŞşĞğÜüÖöÇç', 'iiissgguuoocc'))
  AND h.city IS DISTINCT FROM p.name;
