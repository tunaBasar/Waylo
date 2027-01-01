-- D137 item 6 (y8): a pension or a boutique house has no stars. 0 means "no star rating"; customers then see none.
-- The column stays NOT NULL (every reader keeps its int), only the lower bound moves from 1 to 0.
ALTER TABLE hotels DROP CONSTRAINT IF EXISTS hotels_star_rating_check;
ALTER TABLE hotels ADD CONSTRAINT hotels_star_rating_check CHECK (star_rating BETWEEN 0 AND 5);
