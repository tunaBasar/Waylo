-- D129 SPECIAL-REQUESTS-CONTRACT.md 1: one optional special request and further hotel guest names per order item.
-- V45 (V44 is reserved by lane ox). Row level security like order_items: a partner sees only its organizations' rows.
CREATE TABLE IF NOT EXISTS order_item_special_requests (
    order_item_id            UUID PRIMARY KEY REFERENCES order_items(id) ON DELETE CASCADE,
    order_id                 UUID NOT NULL,
    customer_id              UUID NOT NULL,
    supplier_organization_id UUID,
    vertical                 VARCHAR(10) NOT NULL CHECK (vertical IN ('HOTEL', 'CAR', 'BUS')),
    request_text             VARCHAR(500),
    guest_names_json         TEXT,
    status                   VARCHAR(10) CHECK (status IN ('OPEN', 'ACCEPTED', 'DECLINED')),
    answer_note              VARCHAR(200),
    edit_count               INT NOT NULL DEFAULT 0,
    created_at               TIMESTAMPTZ NOT NULL,
    updated_at               TIMESTAMPTZ NOT NULL,
    answered_at              TIMESTAMPTZ,
    erased_at                TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_special_requests_order ON order_item_special_requests (order_id);
CREATE INDEX IF NOT EXISTS idx_special_requests_org_status ON order_item_special_requests (supplier_organization_id, status);

GRANT SELECT, INSERT, UPDATE, DELETE ON order_item_special_requests TO waylo_app;
ALTER TABLE order_item_special_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_item_special_requests FORCE ROW LEVEL SECURITY;
CREATE POLICY order_item_special_requests_tenant ON order_item_special_requests
    USING (app_mode() <> 'partner' OR supplier_organization_id = ANY (app_org_ids()))
    WITH CHECK (app_mode() <> 'partner' OR supplier_organization_id = ANY (app_org_ids()));
