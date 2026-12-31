-- DECISIONS-3112 2.3 (lane ehliyet): work list of car items Waylo refunds because the driving licence was not approved in
-- time. The car-rental-events listener only writes the row and acknowledges, so one event never blocks the ones behind it;
-- CarLicenceRefundJob works the rows until a final answer (refunded, or nothing left to refund). Technical table like
-- outbox_event: no row level security; the default privileges of V12 give waylo_app access, the grant makes it explicit.
CREATE TABLE car_licence_refunds (
    rental_id       UUID PRIMARY KEY,
    reason          VARCHAR(40)  NOT NULL,
    attempts        INT          NOT NULL DEFAULT 0,
    next_attempt_at TIMESTAMPTZ  NOT NULL DEFAULT now(),
    done_at         TIMESTAMPTZ,
    outcome         VARCHAR(40),
    last_error      VARCHAR(500),
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX idx_car_licence_refunds_due ON car_licence_refunds (next_attempt_at) WHERE done_at IS NULL;
GRANT SELECT, INSERT, UPDATE, DELETE ON car_licence_refunds TO waylo_app;
