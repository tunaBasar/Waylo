-- D130 (01.01.2027): price alerts for hotel stays in the same table as flight and bus alerts. A HOTEL alert is a city or
-- one hotel (hotel_id), exact dates (travel_date = check-in, check_out), the party (adults, children_ages "5,9") and rooms,
-- and an optional wished total. origin = city, destination = the hotel's name or "*" (the whole city); destination_key
-- carries hotel, check-out, rooms and children so the unique key keeps one alert per stay. V18 (goc.py, buffalo).
ALTER TABLE price_alerts ADD COLUMN IF NOT EXISTS hotel_id UUID;
ALTER TABLE price_alerts ADD COLUMN IF NOT EXISTS check_out DATE;
ALTER TABLE price_alerts ADD COLUMN IF NOT EXISTS rooms INT;
ALTER TABLE price_alerts ADD COLUMN IF NOT EXISTS children_ages VARCHAR(64);
ALTER TABLE price_alerts ADD COLUMN IF NOT EXISTS wished_price NUMERIC(12,2);
ALTER TABLE price_alerts ALTER COLUMN destination TYPE VARCHAR(200);
ALTER TABLE price_alerts ALTER COLUMN destination_key TYPE VARCHAR(200);
