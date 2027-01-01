-- D129 follow-up (SPECIAL-REQUESTS-CONTRACT.md 4.1): hotel guest names may change after payment until the check-in day.
-- Every change is kept (old and new names, who, when) and erased together with the request's other personal data.
-- V50 (V46-V47 mouse, V48-V49 snake; notes/MIGRATIONS.md).
ALTER TABLE order_item_special_requests ADD COLUMN IF NOT EXISTS names_changed_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS order_item_guest_name_changes (
    id                       UUID PRIMARY KEY,
    order_item_id            UUID NOT NULL REFERENCES order_items(id) ON DELETE CASCADE,
    supplier_organization_id UUID,
    changed_by               UUID NOT NULL,
    changed_at               TIMESTAMPTZ NOT NULL,
    old_names                TEXT,
    new_names                TEXT
);
CREATE INDEX IF NOT EXISTS idx_guest_name_changes_item ON order_item_guest_name_changes (order_item_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON order_item_guest_name_changes TO waylo_app;
ALTER TABLE order_item_guest_name_changes ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_item_guest_name_changes FORCE ROW LEVEL SECURITY;
CREATE POLICY order_item_guest_name_changes_tenant ON order_item_guest_name_changes
    USING (app_mode() <> 'partner' OR supplier_organization_id = ANY (app_org_ids()))
    WITH CHECK (app_mode() <> 'partner' OR supplier_organization_id = ANY (app_org_ids()));
