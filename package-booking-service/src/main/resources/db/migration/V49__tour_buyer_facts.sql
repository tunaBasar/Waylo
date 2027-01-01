-- TOUR-TRUST-CONTRACT 2 (D135): what a buyer asks and did not find. All optional, shown only when filled, old tours stay
-- valid. Meals per day live in plan_json (breakfast, lunch, dinner on each day), group size is the departure capacity.
ALTER TABLE tours ADD COLUMN IF NOT EXISTS hotel VARCHAR(300);
ALTER TABLE tours ADD COLUMN IF NOT EXISTS vehicle VARCHAR(200);
ALTER TABLE tours ADD COLUMN IF NOT EXISTS roommate_rule VARCHAR(30)
    CHECK (roommate_rule IS NULL OR roommate_rule IN ('SINGLE_SUPPLEMENT', 'SHARE_SAME_GENDER'));
ALTER TABLE tours ADD COLUMN IF NOT EXISTS trip_phone VARCHAR(30);
ALTER TABLE tours ADD COLUMN IF NOT EXISTS complaint_contact VARCHAR(300);
