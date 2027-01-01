-- D125 CAR-SEASON-PRICES-CONTRACT: season daily prices per rate (branch, category, transmission) and the price lines of a rental.
-- A rate without a season keeps exactly today's price.

CREATE TABLE category_rate_seasons (
    id              UUID PRIMARY KEY,
    rate_id         UUID          NOT NULL REFERENCES category_rates (id) ON DELETE CASCADE,
    organization_id UUID          NOT NULL,
    name            VARCHAR(60),
    valid_from      DATE          NOT NULL,
    valid_to        DATE          NOT NULL,
    daily_rate      NUMERIC(12,2) NOT NULL CHECK (daily_rate > 0),
    version         BIGINT        NOT NULL DEFAULT 0,
    created_at      TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ   NOT NULL DEFAULT now(),
    CHECK (valid_to >= valid_from)
);
CREATE INDEX idx_rate_seasons_rate ON category_rate_seasons (rate_id, valid_from);
CREATE INDEX idx_rate_seasons_org ON category_rate_seasons (organization_id);

-- Two seasons of one rate never overlap, also for two parallel requests: the trigger locks the rate row first, so the
-- second writer waits for the first commit and then sees its season (the service checks the same way for a clear 422).
CREATE OR REPLACE FUNCTION category_rate_seasons_no_overlap() RETURNS trigger
    LANGUAGE plpgsql
AS $$
BEGIN
    PERFORM 1 FROM category_rates WHERE id = NEW.rate_id FOR UPDATE;
    IF EXISTS (SELECT 1 FROM category_rate_seasons s
               WHERE s.rate_id = NEW.rate_id AND s.id <> NEW.id
                 AND s.valid_from <= NEW.valid_to AND NEW.valid_from <= s.valid_to) THEN
        RAISE EXCEPTION 'SEASON_OVERLAP' USING ERRCODE = '23P01';
    END IF;
    RETURN NEW;
END
$$;

CREATE TRIGGER trg_category_rate_seasons_no_overlap
    BEFORE INSERT OR UPDATE ON category_rate_seasons
    FOR EACH ROW EXECUTE FUNCTION category_rate_seasons_no_overlap();

-- Row level security exactly like category_rates (V6).
GRANT SELECT, INSERT, UPDATE, DELETE ON category_rate_seasons TO waylo_app;
ALTER TABLE category_rate_seasons ENABLE ROW LEVEL SECURITY;
ALTER TABLE category_rate_seasons FORCE ROW LEVEL SECURITY;
CREATE POLICY category_rate_seasons_read ON category_rate_seasons FOR SELECT
    USING (app_mode() <> 'partner' OR organization_id = ANY (app_org_ids()));
CREATE POLICY category_rate_seasons_insert ON category_rate_seasons FOR INSERT
    WITH CHECK (app_mode() IN ('service', 'admin') OR (app_mode() = 'partner' AND organization_id = ANY (app_org_ids())));
CREATE POLICY category_rate_seasons_update ON category_rate_seasons FOR UPDATE
    USING (app_mode() IN ('service', 'admin') OR (app_mode() = 'partner' AND organization_id = ANY (app_org_ids())))
    WITH CHECK (app_mode() IN ('service', 'admin') OR (app_mode() = 'partner' AND organization_id = ANY (app_org_ids())));
CREATE POLICY category_rate_seasons_delete ON category_rate_seasons FOR DELETE
    USING (app_mode() IN ('service', 'admin') OR (app_mode() = 'partner' AND organization_id = ANY (app_org_ids())));

-- Price lines of a rental in rental order, equal neighbours joined. Null for rentals before V15 (one line of daily_rate).
ALTER TABLE rentals ADD COLUMN price_lines JSONB;
