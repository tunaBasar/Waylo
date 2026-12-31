-- Demo and stock photos carry their credit (author, licence, source) like the hotel media; shown under the photo.
ALTER TABLE tour_photos ADD COLUMN credit VARCHAR(300);
