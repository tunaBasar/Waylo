-- y7-2 / hog 01.01.2027: sales of a tour departure close this many hours before its start, set by the agency (2..168),
-- shown to the buyer. Before: 30 minutes, the bus setting, so a tour of 08:55 was on sale at 08:10.
ALTER TABLE tours ADD COLUMN IF NOT EXISTS sales_close_hours SMALLINT NOT NULL DEFAULT 24
    CHECK (sales_close_hours BETWEEN 2 AND 168);
