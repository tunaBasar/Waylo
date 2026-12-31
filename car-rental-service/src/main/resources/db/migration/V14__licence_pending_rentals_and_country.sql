-- DECISIONS-3112 section 2. driver_licences and rentals are covered as before: driver_licences is not tenant owned (V8,
-- no RLS), rentals keeps its partner policy of V7 (new columns need nothing extra).
-- 2.5: country of the licence (ISO 3166 alpha-2, old rows TR), class OTHER only for foreign licences until the reviewer
-- chooses B or BE, an optional third image (translation or international driving permit).
ALTER TABLE driver_licences ADD COLUMN country VARCHAR(2) NOT NULL DEFAULT 'TR';
ALTER TABLE driver_licences ADD COLUMN extra_storage_key VARCHAR(64);
ALTER TABLE driver_licences ADD COLUMN extra_content_type VARCHAR(60);
CREATE INDEX idx_driver_licences_country ON driver_licences (country);

-- 2.1 to 2.3: a rental ordered while the licence was PENDING. The approval fills the licence snapshot columns of V9 and
-- clears licence_pending; at licence_deadline_at (pickup minus 24 h) a job cancels it free of charge. The rate's licence
-- rules are kept so the approval checks the rental against what was sold. cancel_reason says why Waylo cancelled.
ALTER TABLE rentals ADD COLUMN licence_pending BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE rentals ADD COLUMN licence_deadline_at TIMESTAMPTZ;
ALTER TABLE rentals ADD COLUMN min_license_years INT;
ALTER TABLE rentals ADD COLUMN min_driver_age INT;
ALTER TABLE rentals ADD COLUMN cancel_reason VARCHAR(40);
CREATE INDEX idx_rentals_licence_pending ON rentals (licence_deadline_at) WHERE licence_pending;
