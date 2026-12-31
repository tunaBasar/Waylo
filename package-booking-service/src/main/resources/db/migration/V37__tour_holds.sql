-- DECISIONS-3112-CONTRACT 8.3: a tour hold lives in the same database as the order. Taking places is one conditional
-- UPDATE on tour_departures.taken (capacity guard), so of two buyers of the last place exactly one wins.
-- passengers_json keeps identity, birth date and guardian of every traveller for the agency's list; it never goes to mails.
CREATE TABLE IF NOT EXISTS tour_holds (
    id               UUID PRIMARY KEY,
    departure_id     UUID          NOT NULL REFERENCES tour_departures (id),
    tour_id          UUID          NOT NULL REFERENCES tours (id),
    organization_id  UUID          NOT NULL,
    order_id         UUID          NOT NULL,
    customer_id      UUID          NOT NULL,
    idempotency_key  VARCHAR(80)   NOT NULL UNIQUE,
    places           INT           NOT NULL CHECK (places >= 1),
    adults           INT           NOT NULL CHECK (adults >= 0),
    children         INT           NOT NULL CHECK (children >= 0),
    single_rooms     INT           NOT NULL DEFAULT 0 CHECK (single_rooms >= 0),
    total_amount     NUMERIC(12,2) NOT NULL CHECK (total_amount >= 0),
    currency         CHAR(3)       NOT NULL,
    passengers_json  TEXT          NOT NULL,
    contact_phone    VARCHAR(30) NULL,
    contact_email    VARCHAR(200) NULL,
    status           VARCHAR(20)   NOT NULL CHECK (status IN ('HELD', 'CONFIRMED', 'RELEASED')),
    expires_at       TIMESTAMPTZ   NOT NULL,
    created_at       TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ   NOT NULL DEFAULT now(),
    CONSTRAINT tour_holds_party CHECK (adults + children = places)
);
CREATE INDEX IF NOT EXISTS idx_tour_holds_departure ON tour_holds (departure_id, status);
CREATE INDEX IF NOT EXISTS idx_tour_holds_expiry ON tour_holds (expires_at) WHERE status = 'HELD';
CREATE INDEX IF NOT EXISTS idx_tour_holds_order ON tour_holds (order_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON tour_holds TO waylo_app;
