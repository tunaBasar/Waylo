-- D143 pets: the rental company's own pet rule, shown before buying. No row or NULL = the company said nothing (the
-- client shows nothing). Guide dogs are not pets and are never limited by this text.
CREATE TABLE car_company_rules (
    organization_id UUID PRIMARY KEY,
    pet_rule        VARCHAR(300),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Row level security exactly like category_rates (V6).
GRANT SELECT, INSERT, UPDATE, DELETE ON car_company_rules TO waylo_app;
ALTER TABLE car_company_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE car_company_rules FORCE ROW LEVEL SECURITY;
CREATE POLICY car_company_rules_read ON car_company_rules FOR SELECT
    USING (app_mode() <> 'partner' OR organization_id = ANY (app_org_ids()));
CREATE POLICY car_company_rules_insert ON car_company_rules FOR INSERT
    WITH CHECK (app_mode() IN ('service', 'admin') OR (app_mode() = 'partner' AND organization_id = ANY (app_org_ids())));
CREATE POLICY car_company_rules_update ON car_company_rules FOR UPDATE
    USING (app_mode() IN ('service', 'admin') OR (app_mode() = 'partner' AND organization_id = ANY (app_org_ids())))
    WITH CHECK (app_mode() IN ('service', 'admin') OR (app_mode() = 'partner' AND organization_id = ANY (app_org_ids())));
CREATE POLICY car_company_rules_delete ON car_company_rules FOR DELETE
    USING (app_mode() IN ('service', 'admin') OR (app_mode() = 'partner' AND organization_id = ANY (app_org_ids())));
