-- DUFFEL-ADAPTER-CONTRACT.md 2.4 and 3.1: paid-supplier holds and the last good TCMB rates
-- passport_number lives only until the Duffel order exists or the hold ends, then NULL; passport_last3 stays (fox 08.12)

CREATE TABLE IF NOT EXISTS supplier_holds (
    id                      UUID PRIMARY KEY,
    supplier                VARCHAR(20)    NOT NULL,
    idempotency_key         VARCHAR(100)   NOT NULL UNIQUE,
    order_correlation_id    VARCHAR(100),
    principal_user_id       UUID           NOT NULL,
    duffel_offer_id         VARCHAR(80)    NOT NULL,
    duffel_order_id         VARCHAR(80),
    duffel_passenger_id     VARCHAR(80),
    passenger_given_name    VARCHAR(80)    NOT NULL,
    passenger_family_name   VARCHAR(80)    NOT NULL,
    passenger_title         VARCHAR(4)     NOT NULL,
    passenger_gender        VARCHAR(1)     NOT NULL,
    passenger_born_on       DATE           NOT NULL,
    passenger_email         VARCHAR(254)   NOT NULL,
    passenger_phone         VARCHAR(20)    NOT NULL,
    passport_number         VARCHAR(30),
    passport_last3          VARCHAR(3),
    passport_country        VARCHAR(2),
    passport_expiry         DATE,
    itinerary_json          TEXT           NOT NULL,
    conditions_of_carriage_url VARCHAR(500),
    airline                 VARCHAR(100)   NOT NULL,
    flight_number           VARCHAR(10)    NOT NULL,
    departure_airport       VARCHAR(3)     NOT NULL,
    arrival_airport         VARCHAR(3)     NOT NULL,
    departure_time          TIMESTAMPTZ    NOT NULL,
    arrival_time            TIMESTAMPTZ    NOT NULL,
    international           BOOLEAN        NOT NULL,
    currency                VARCHAR(3)     NOT NULL DEFAULT 'TRY',
    total_amount            NUMERIC(12, 2) NOT NULL,
    supplier_currency       VARCHAR(3)     NOT NULL,
    supplier_amount         NUMERIC(12, 2) NOT NULL,
    supplier_paid_amount    NUMERIC(12, 2),
    fx_rate                 NUMERIC(14, 6) NOT NULL,
    fx_date                 DATE           NOT NULL,
    status                  VARCHAR(20)    NOT NULL,
    hold_expires_at         TIMESTAMPTZ    NOT NULL,
    pnr                     VARCHAR(20),
    ticket_numbers          VARCHAR(400),
    refund_quote_id         VARCHAR(80),
    refund_amount           NUMERIC(12, 2),
    refund_currency         VARCHAR(3),
    refund_to               VARCHAR(30),
    refund_try              NUMERIC(12, 2),
    refund_quote_expires_at TIMESTAMPTZ,
    version                 BIGINT         NOT NULL DEFAULT 0,
    created_at              TIMESTAMPTZ    NOT NULL DEFAULT now(),
    updated_at              TIMESTAMPTZ    NOT NULL DEFAULT now(),
    CONSTRAINT chk_supplier_holds_status
        CHECK (status IN ('HELD', 'CONFIRMED', 'CANCELLED', 'EXPIRED', 'TICKETING_UNKNOWN'))
);

CREATE INDEX IF NOT EXISTS idx_supplier_holds_status_expiry ON supplier_holds (status, hold_expires_at);

CREATE TABLE IF NOT EXISTS fx_rates (
    currency      VARCHAR(3)     NOT NULL,
    rate_date     DATE           NOT NULL,
    forex_selling NUMERIC(14, 6) NOT NULL,
    fetched_at    TIMESTAMPTZ    NOT NULL,
    PRIMARY KEY (currency, rate_date)
);
