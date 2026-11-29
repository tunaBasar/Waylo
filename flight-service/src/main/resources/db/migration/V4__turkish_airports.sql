-- Search/discovery: Turkish civil airports open to passenger traffic (DHMI), scheduled service varies, Turkish spelling.
INSERT INTO airports (id, iata_code, name, city, country, timezone)
SELECT gen_random_uuid(), v.iata_code, v.name, v.city, 'Türkiye', 'Europe/Istanbul'
FROM (VALUES
    ('IST', 'İstanbul Havalimanı', 'İstanbul'),
    ('SAW', 'İstanbul Sabiha Gökçen Havalimanı', 'İstanbul'),
    ('ESB', 'Ankara Esenboğa Havalimanı', 'Ankara'),
    ('ADB', 'İzmir Adnan Menderes Havalimanı', 'İzmir'),
    ('AYT', 'Antalya Havalimanı', 'Antalya'),
    ('DLM', 'Muğla Dalaman Havalimanı', 'Muğla'),
    ('BJV', 'Milas-Bodrum Havalimanı', 'Bodrum'),
    ('GZP', 'Gazipaşa-Alanya Havalimanı', 'Alanya'),
    ('COV', 'Adana-Mersin Çukurova Havalimanı', 'Adana'),
    ('TZX', 'Trabzon Havalimanı', 'Trabzon'),
    ('ERZ', 'Erzurum Havalimanı', 'Erzurum'),
    ('VAN', 'Van Ferit Melen Havalimanı', 'Van'),
    ('DIY', 'Diyarbakır Havalimanı', 'Diyarbakır'),
    ('GZT', 'Gaziantep Havalimanı', 'Gaziantep'),
    ('KYA', 'Konya Havalimanı', 'Konya'),
    ('ASR', 'Kayseri Erkilet Havalimanı', 'Kayseri'),
    ('SZF', 'Samsun Çarşamba Havalimanı', 'Samsun'),
    ('MLX', 'Malatya Erhaç Havalimanı', 'Malatya'),
    ('EZS', 'Elazığ Havalimanı', 'Elazığ'),
    ('HTY', 'Hatay Havalimanı', 'Hatay'),
    ('KSY', 'Kars Harakani Havalimanı', 'Kars'),
    ('NAV', 'Nevşehir Kapadokya Havalimanı', 'Nevşehir'),
    ('ERC', 'Erzincan Yıldırım Akbulut Havalimanı', 'Erzincan'),
    ('AJI', 'Ağrı Ahmed-i Hani Havalimanı', 'Ağrı'),
    ('BAL', 'Batman Havalimanı', 'Batman'),
    ('MSR', 'Muş Sultan Alparslan Havalimanı', 'Muş'),
    ('SXZ', 'Siirt Havalimanı', 'Siirt'),
    ('NKT', 'Şırnak Şerafettin Elçi Havalimanı', 'Şırnak'),
    ('GNY', 'Şanlıurfa GAP Havalimanı', 'Şanlıurfa'),
    ('MQM', 'Mardin Havalimanı', 'Mardin'),
    ('ADF', 'Adıyaman Havalimanı', 'Adıyaman'),
    ('KCM', 'Kahramanmaraş Havalimanı', 'Kahramanmaraş'),
    ('VAS', 'Sivas Nuri Demirağ Havalimanı', 'Sivas'),
    ('TEQ', 'Tekirdağ Çorlu Atatürk Havalimanı', 'Tekirdağ'),
    ('CKZ', 'Çanakkale Havalimanı', 'Çanakkale'),
    ('EDO', 'Balıkesir Koca Seyit Havalimanı', 'Balıkesir'),
    ('YEI', 'Bursa Yenişehir Havalimanı', 'Bursa'),
    ('KZR', 'Kütahya Zafer Havalimanı', 'Kütahya'),
    ('USQ', 'Uşak Havalimanı', 'Uşak'),
    ('DNZ', 'Denizli Çardak Havalimanı', 'Denizli'),
    ('ISE', 'Isparta Süleyman Demirel Havalimanı', 'Isparta'),
    ('KFS', 'Kastamonu Havalimanı', 'Kastamonu'),
    ('SIC', 'Sinop Havalimanı', 'Sinop'),
    ('TJK', 'Tokat Havalimanı', 'Tokat'),
    ('OGU', 'Ordu-Giresun Havalimanı', 'Ordu'),
    ('RZV', 'Rize-Artvin Havalimanı', 'Rize'),
    ('IGD', 'Iğdır Havalimanı', 'Iğdır'),
    ('BGG', 'Bingöl Havalimanı', 'Bingöl'),
    ('YKO', 'Hakkâri Yüksekova Selahaddin Eyyubi Havalimanı', 'Hakkâri'),
    ('MZH', 'Amasya Merzifon Havalimanı', 'Amasya'),
    ('AOE', 'Eskişehir Hasan Polatkan Havalimanı', 'Eskişehir'),
    ('ONQ', 'Zonguldak Çaycuma Havalimanı', 'Zonguldak'),
    ('KCO', 'Kocaeli Cengiz Topel Havalimanı', 'Kocaeli'),
    ('BZI', 'Balıkesir Merkez Havalimanı', 'Balıkesir'),
    ('GKD', 'Çanakkale Gökçeada Havalimanı', 'Çanakkale')
) AS v (iata_code, name, city)
ON CONFLICT (iata_code) DO NOTHING;

-- Rename only the demo rows created by scripts/seed-demo.py (exact old ASCII values).
UPDATE airports SET name = 'İstanbul Havalimanı', city = 'İstanbul', country = 'Türkiye', updated_at = NOW()
WHERE iata_code = 'IST' AND name = 'Istanbul Havalimani' AND city = 'Istanbul';
UPDATE airports SET name = 'İstanbul Sabiha Gökçen Havalimanı', city = 'İstanbul', country = 'Türkiye', updated_at = NOW()
WHERE iata_code = 'SAW' AND name = 'Sabiha Gokcen Havalimani' AND city = 'Istanbul';
UPDATE airports SET name = 'Ankara Esenboğa Havalimanı', city = 'Ankara', country = 'Türkiye', updated_at = NOW()
WHERE iata_code = 'ESB' AND name = 'Esenboga Havalimani' AND city = 'Ankara';
UPDATE airports SET name = 'İzmir Adnan Menderes Havalimanı', city = 'İzmir', country = 'Türkiye', updated_at = NOW()
WHERE iata_code = 'ADB' AND name = 'Adnan Menderes Havalimani' AND city = 'Izmir';
UPDATE airports SET name = 'Antalya Havalimanı', city = 'Antalya', country = 'Türkiye', updated_at = NOW()
WHERE iata_code = 'AYT' AND name = 'Antalya Havalimani' AND city = 'Antalya';
UPDATE airports SET name = 'Milas-Bodrum Havalimanı', city = 'Bodrum', country = 'Türkiye', updated_at = NOW()
WHERE iata_code = 'BJV' AND name = 'Milas-Bodrum Havalimani' AND city = 'Bodrum';
