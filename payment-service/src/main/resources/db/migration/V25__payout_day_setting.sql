-- DECISIONS-3112-CONTRACT.md 10.2: "N iş günü" shown on /isletme. No row = empty = no promise on the page.
CREATE TABLE payout_day_setting (
    id            SMALLINT PRIMARY KEY CHECK (id = 1),
    business_days INTEGER NOT NULL CHECK (business_days BETWEEN 1 AND 60),
    updated_by    UUID,
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
