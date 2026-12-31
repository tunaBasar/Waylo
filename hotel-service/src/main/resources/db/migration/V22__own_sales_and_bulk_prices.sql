-- D123 section 4.1 and 4.2: rooms the hotel sold itself, and stored bulk price operations with undo.
--
-- A night's availability = allotment - out_of_service - held - confirmed - own_sold.
-- own_sold is the per night sum of the active (not cancelled) hotel_own_sales rows. It lives on the
-- daily_inventory row so the existing pessimistic row lock serialises a hold and an own sale on the last room.

ALTER TABLE daily_inventory
    ADD COLUMN own_sold INT NOT NULL DEFAULT 0 CHECK (own_sold >= 0);

ALTER TABLE daily_inventory DROP CONSTRAINT chk_daily_inventory_available;
ALTER TABLE daily_inventory
    ADD CONSTRAINT chk_daily_inventory_available
        CHECK (allotment - out_of_service - held - confirmed - own_sold >= 0);

CREATE TABLE hotel_own_sales (
    id              UUID PRIMARY KEY,
    hotel_id        UUID NOT NULL,
    room_type_id    UUID NOT NULL,
    check_in        DATE NOT NULL,
    check_out       DATE NOT NULL,
    rooms           INT NOT NULL CHECK (rooms BETWEEN 1 AND 100),
    guest_name      VARCHAR(120),
    note            VARCHAR(500),
    created_by      UUID NOT NULL,
    created_at      TIMESTAMP NOT NULL DEFAULT NOW(),
    cancelled_at    TIMESTAMP,
    cancelled_by    UUID,
    CONSTRAINT chk_own_sale_dates CHECK (check_out > check_in AND check_out - check_in <= 60),
    FOREIGN KEY (hotel_id, room_type_id) REFERENCES room_types (hotel_id, id) ON DELETE CASCADE
);

CREATE INDEX idx_own_sales_hotel_dates ON hotel_own_sales (hotel_id, check_in, check_out);

-- One row per bulk price operation (one audit entry), one row per changed night and occupancy.
CREATE TABLE bulk_price_operations (
    id                UUID PRIMARY KEY,
    organization_id   UUID NOT NULL,
    actor_user_id     UUID NOT NULL,
    action            VARCHAR(20) NOT NULL CHECK (action IN ('SET', 'PERCENT_UP', 'PERCENT_DOWN', 'AMOUNT_UP', 'AMOUNT_DOWN')),
    value             NUMERIC(12,2) NOT NULL,
    rounding          INT NOT NULL CHECK (rounding IN (0, 1, 5, 10, 50)),
    date_from         DATE NOT NULL,
    date_to           DATE NOT NULL,
    weekdays          VARCHAR(20) NOT NULL,
    hotel_ids         TEXT NOT NULL,
    changed_rows      INT NOT NULL,
    created_at        TIMESTAMP NOT NULL DEFAULT NOW(),
    undone_at         TIMESTAMP,
    undone_by         UUID
);

CREATE INDEX idx_bulk_price_operations_org ON bulk_price_operations (organization_id, created_at DESC);

CREATE TABLE bulk_price_changes (
    id               UUID PRIMARY KEY,
    operation_id     UUID NOT NULL REFERENCES bulk_price_operations (id) ON DELETE CASCADE,
    hotel_id         UUID NOT NULL,
    daily_rate_id    UUID NOT NULL,
    room_type_id     UUID NOT NULL,
    rate_plan_id     UUID NOT NULL,
    stay_date        DATE NOT NULL,
    occupancy        INT NOT NULL,
    old_amount       NUMERIC(12,2) NOT NULL,
    new_amount       NUMERIC(12,2) NOT NULL,
    old_source       VARCHAR(10) NOT NULL,
    version_after    BIGINT NOT NULL
);

CREATE INDEX idx_bulk_price_changes_operation ON bulk_price_changes (operation_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON hotel_own_sales, bulk_price_operations, bulk_price_changes TO waylo_app;

-- Same partner scope as the other hotel child tables (V9, V14).
DO $$
DECLARE
    t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['hotel_own_sales', 'bulk_price_changes']
    LOOP
        EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
        EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
        EXECUTE format('CREATE POLICY %I ON %I FOR SELECT USING (app_mode() <> ''partner'' OR app_hotel_in_scope(hotel_id))', t || '_read', t);
        EXECUTE format('CREATE POLICY %I ON %I FOR INSERT WITH CHECK (app_mode() IN (''service'', ''admin'') OR (app_mode() = ''partner'' AND app_hotel_in_scope(hotel_id)))', t || '_insert', t);
        EXECUTE format('CREATE POLICY %I ON %I FOR UPDATE USING (app_mode() IN (''service'', ''admin'') OR (app_mode() = ''partner'' AND app_hotel_in_scope(hotel_id))) WITH CHECK (app_mode() IN (''service'', ''admin'') OR (app_mode() = ''partner'' AND app_hotel_in_scope(hotel_id)))', t || '_update', t);
        EXECUTE format('CREATE POLICY %I ON %I FOR DELETE USING (app_mode() IN (''service'', ''admin'') OR (app_mode() = ''partner'' AND app_hotel_in_scope(hotel_id)))', t || '_delete', t);
    END LOOP;
END
$$;

-- Operations are scoped by organization directly.
ALTER TABLE bulk_price_operations ENABLE ROW LEVEL SECURITY;
ALTER TABLE bulk_price_operations FORCE ROW LEVEL SECURITY;
CREATE POLICY bulk_price_operations_read ON bulk_price_operations FOR SELECT
    USING (app_mode() <> 'partner' OR organization_id = ANY (app_org_ids()));
CREATE POLICY bulk_price_operations_insert ON bulk_price_operations FOR INSERT
    WITH CHECK (app_mode() IN ('service', 'admin') OR (app_mode() = 'partner' AND organization_id = ANY (app_org_ids())));
CREATE POLICY bulk_price_operations_update ON bulk_price_operations FOR UPDATE
    USING (app_mode() IN ('service', 'admin') OR (app_mode() = 'partner' AND organization_id = ANY (app_org_ids())))
    WITH CHECK (app_mode() IN ('service', 'admin') OR (app_mode() = 'partner' AND organization_id = ANY (app_org_ids())));
