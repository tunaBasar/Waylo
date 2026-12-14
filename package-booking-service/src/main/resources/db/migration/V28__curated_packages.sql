-- D118 (CURATED-PACKAGES-CONTRACT.md 1): ready-made holiday packages published by partners (moderated) or by Waylo.
-- No RLS policy: public reads only see PUBLISHED rows, partner and admin authorization is checked in the service layer
-- (same as orders, see V12). Prices are never stored, every price is live at the chosen dates.
CREATE TABLE IF NOT EXISTS curated_packages (
    id               UUID PRIMARY KEY,
    owner_type       VARCHAR(10)  NOT NULL CHECK (owner_type IN ('WAYLO', 'PARTNER')),
    organization_id  UUID NULL,
    creator_name     VARCHAR(120) NOT NULL,
    status           VARCHAR(20)  NOT NULL CHECK (status IN ('DRAFT', 'PENDING_REVIEW', 'PUBLISHED', 'REJECTED', 'ARCHIVED')),
    rejection_reason VARCHAR(500) NULL,
    title            VARCHAR(80)  NOT NULL,
    summary          VARCHAR(200) NOT NULL,
    description      VARCHAR(2000) NULL,
    city             VARCHAR(80)  NOT NULL,
    nights           SMALLINT     NOT NULL CHECK (nights BETWEEN 1 AND 21),
    start_from       DATE NULL,
    start_to         DATE NULL,
    hotel_id         UUID         NOT NULL,
    hotel_name       VARCHAR(200) NOT NULL,
    hotel_stars      SMALLINT NULL,
    cover_media_id   UUID NULL,
    cover_credit     VARCHAR(300) NULL,
    room_type_id     UUID NULL,
    room_type_name   VARCHAR(200) NULL,
    transport_mode   VARCHAR(10)  NOT NULL CHECK (transport_mode IN ('FLIGHT', 'BUS', 'NONE')),
    origin_city      VARCHAR(80) NULL,
    car_branch_id    UUID NULL,
    car_branch_name  VARCHAR(200) NULL,
    car_category     VARCHAR(20) NULL,
    created_by       UUID         NOT NULL,
    created_at       TIMESTAMPTZ  NOT NULL,
    updated_at       TIMESTAMPTZ  NOT NULL,
    submitted_at     TIMESTAMPTZ NULL,
    published_at     TIMESTAMPTZ NULL,
    version          BIGINT       NOT NULL DEFAULT 0,
    CONSTRAINT curated_packages_owner_org CHECK ((owner_type = 'WAYLO' AND organization_id IS NULL)
                                              OR (owner_type = 'PARTNER' AND organization_id IS NOT NULL)),
    CONSTRAINT curated_packages_window CHECK (start_from IS NULL OR start_to IS NULL OR start_to >= start_from)
);

CREATE INDEX IF NOT EXISTS idx_curated_packages_status_published ON curated_packages (status, published_at DESC);
CREATE INDEX IF NOT EXISTS idx_curated_packages_org ON curated_packages (organization_id);
CREATE INDEX IF NOT EXISTS idx_curated_packages_city ON curated_packages (city);

GRANT SELECT, INSERT, UPDATE, DELETE ON curated_packages TO waylo_app;

ALTER TABLE orders ADD COLUMN IF NOT EXISTS curated_package_id UUID NULL;
CREATE INDEX IF NOT EXISTS idx_orders_curated_package ON orders (curated_package_id) WHERE curated_package_id IS NOT NULL;
