-- DECISIONS-3112-CONTRACT 8.1 and 8.2: travel agency documents, tours, their photos and departures.
-- No RLS policy (same as curated_packages, V28): public reads only see PUBLISHED tours and APPROVED photos, partner and
-- admin authorization is checked in the service layer (TOUR_MANAGE through auth-service, ADMIN role).

CREATE TABLE IF NOT EXISTS agency_documents (
    id              UUID PRIMARY KEY,
    organization_id UUID         NOT NULL,
    type            VARCHAR(30)  NOT NULL CHECK (type IN ('TURSAB_CERTIFICATE', 'TAX_CERTIFICATE')),
    document_number VARCHAR(100) NOT NULL,
    valid_until     DATE NULL,
    status          VARCHAR(20)  NOT NULL CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
    reject_reason   VARCHAR(500) NULL,
    file_name       VARCHAR(200) NOT NULL,
    content_type    VARCHAR(50)  NOT NULL,
    size_bytes      BIGINT       NOT NULL,
    storage_key     VARCHAR(64)  NOT NULL,
    uploaded_by     UUID         NOT NULL,
    reviewed_by     UUID NULL,
    reviewed_at     TIMESTAMPTZ NULL,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_agency_documents_org ON agency_documents (organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_agency_documents_status ON agency_documents (status, created_at);

CREATE TABLE IF NOT EXISTS tours (
    id                  UUID PRIMARY KEY,
    organization_id     UUID          NOT NULL,
    agency_name         VARCHAR(120)  NOT NULL,
    status              VARCHAR(20)   NOT NULL CHECK (status IN ('DRAFT', 'PENDING_REVIEW', 'PUBLISHED', 'REJECTED', 'ARCHIVED')),
    rejection_reason    VARCHAR(500) NULL,
    title               VARCHAR(100)  NOT NULL,
    summary             VARCHAR(300)  NOT NULL,
    description         VARCHAR(4000) NULL,
    departure_city      VARCHAR(80)   NOT NULL,
    places_json         TEXT          NOT NULL DEFAULT '[]',
    days                SMALLINT      NOT NULL CHECK (days BETWEEN 1 AND 60),
    nights              SMALLINT      NOT NULL CHECK (nights BETWEEN 0 AND 59),
    plan_json           TEXT          NOT NULL DEFAULT '[]',
    included_json       TEXT          NOT NULL DEFAULT '[]',
    excluded_json       TEXT          NOT NULL DEFAULT '[]',
    meeting_point       VARCHAR(300) NULL,
    languages           VARCHAR(200) NULL,
    min_age             SMALLINT NULL CHECK (min_age IS NULL OR min_age BETWEEN 0 AND 99),
    max_age             SMALLINT NULL CHECK (max_age IS NULL OR max_age BETWEEN 0 AND 120),
    accessibility_note  VARCHAR(1000) NULL,
    -- Paket Tur Sözleşmeleri Yönetmeliği m.16: free cancellation until at least 30 days before the start; the agency may
    -- grant a longer free period (fewer days). After the deadline no refund.
    free_cancel_days    SMALLINT      NOT NULL DEFAULT 30 CHECK (free_cancel_days BETWEEN 1 AND 30),
    price_adult         NUMERIC(12,2) NOT NULL CHECK (price_adult > 0),
    price_child         NUMERIC(12,2) NULL CHECK (price_child IS NULL OR price_child >= 0),
    child_max_age       SMALLINT NULL CHECK (child_max_age IS NULL OR child_max_age BETWEEN 0 AND 17),
    single_supplement   NUMERIC(12,2) NULL CHECK (single_supplement IS NULL OR single_supplement >= 0),
    currency            CHAR(3)       NOT NULL DEFAULT 'TRY',
    created_by          UUID          NOT NULL,
    created_at          TIMESTAMPTZ   NOT NULL,
    updated_at          TIMESTAMPTZ   NOT NULL,
    submitted_at        TIMESTAMPTZ NULL,
    published_at        TIMESTAMPTZ NULL,
    version             BIGINT        NOT NULL DEFAULT 0,
    CONSTRAINT tours_nights CHECK (nights <= days),
    CONSTRAINT tours_ages CHECK (min_age IS NULL OR max_age IS NULL OR max_age >= min_age)
);
CREATE INDEX IF NOT EXISTS idx_tours_status ON tours (status, published_at DESC);
CREATE INDEX IF NOT EXISTS idx_tours_org ON tours (organization_id);

CREATE TABLE IF NOT EXISTS tour_photos (
    id            UUID PRIMARY KEY,
    tour_id       UUID         NOT NULL REFERENCES tours (id),
    position      SMALLINT     NOT NULL,
    storage_key   VARCHAR(64)  NOT NULL,
    content_type  VARCHAR(50)  NOT NULL,
    size_bytes    BIGINT       NOT NULL,
    review_status VARCHAR(20)  NOT NULL CHECK (review_status IN ('PENDING', 'APPROVED', 'REJECTED')),
    reject_reason VARCHAR(500) NULL,
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_tour_photos_tour ON tour_photos (tour_id, position);

-- taken = places held by unpaid holds plus places sold; the capacity guard is one conditional UPDATE (V37 holds).
CREATE TABLE IF NOT EXISTS tour_departures (
    id             UUID PRIMARY KEY,
    tour_id        UUID          NOT NULL REFERENCES tours (id),
    start_date     DATE          NOT NULL,
    start_time     TIME          NOT NULL,
    capacity       INT           NOT NULL CHECK (capacity BETWEEN 1 AND 1000),
    taken          INT           NOT NULL DEFAULT 0 CHECK (taken >= 0),
    price_adult    NUMERIC(12,2) NULL CHECK (price_adult IS NULL OR price_adult > 0),
    price_child    NUMERIC(12,2) NULL CHECK (price_child IS NULL OR price_child >= 0),
    min_people     INT NULL CHECK (min_people IS NULL OR min_people >= 1),
    state          VARCHAR(20)   NOT NULL CHECK (state IN ('OPEN', 'GUARANTEED', 'CLOSED', 'CANCELLED')),
    cancel_reason  VARCHAR(500) NULL,
    cancelled_at   TIMESTAMPTZ NULL,
    created_at     TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at     TIMESTAMPTZ   NOT NULL DEFAULT now(),
    CONSTRAINT tour_departures_capacity CHECK (taken <= capacity)
);
CREATE INDEX IF NOT EXISTS idx_tour_departures_tour ON tour_departures (tour_id, start_date);

GRANT SELECT, INSERT, UPDATE, DELETE ON agency_documents, tours, tour_photos, tour_departures TO waylo_app;
