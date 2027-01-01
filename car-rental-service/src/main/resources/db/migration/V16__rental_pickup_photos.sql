-- Car return lane 2 (A): photos at the handover, stored exactly like the return photos (same table, files, size rules,
-- metadata stripping and clean-up). kind tells them apart; a return version only lists RETURN photos.
ALTER TABLE rental_return_photos ADD COLUMN kind VARCHAR(10) NOT NULL DEFAULT 'RETURN'
    CHECK (kind IN ('RETURN', 'PICKUP'));
CREATE INDEX idx_rental_return_photos_kind ON rental_return_photos (rental_id, kind);
