-- V7: price alerts for flight and bus routes (SEARCH-DISCOVERY-CONTRACT.md section 18). customer_id is a cross-service
-- reference (no FK). origin_key / destination_key are folded (trim, Turkish letters to ASCII, lower case).
CREATE TABLE price_alerts (
    id                  UUID          PRIMARY KEY,
    customer_id         UUID          NOT NULL,
    vertical            VARCHAR(8)    NOT NULL,
    origin              VARCHAR(64)   NOT NULL,
    destination         VARCHAR(64)   NOT NULL,
    origin_key          VARCHAR(64)   NOT NULL,
    destination_key     VARCHAR(64)   NOT NULL,
    travel_date         DATE          NOT NULL,
    adults              INT           NOT NULL DEFAULT 1,
    currency            CHAR(3),
    baseline_price      NUMERIC(12,2),
    last_price          NUMERIC(12,2),
    last_notified_price NUMERIC(12,2),
    status              VARCHAR(12)   NOT NULL,
    last_checked_at     TIMESTAMPTZ,
    created_at          TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_price_alerts_key UNIQUE (customer_id, vertical, origin_key, destination_key, travel_date, adults)
);
CREATE INDEX idx_price_alerts_customer ON price_alerts (customer_id);
CREATE INDEX idx_price_alerts_due ON price_alerts (status, last_checked_at NULLS FIRST);
