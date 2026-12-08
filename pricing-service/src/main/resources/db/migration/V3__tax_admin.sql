-- TAX-ADMIN-CONTRACT.md section 1.1: dated, audited tax rate rows, tax types limited to KDV and KONAKLAMA_VERGISI.
-- Migration note: legacy rows are mapped (VAT/KDV -> KDV, ACCOMMODATION* -> KONAKLAMA_VERGISI, vertical names to
-- HOTEL/CAR/FLIGHT/BUS). A row that cannot be mapped stops the migration with a clear message instead of being dropped.

UPDATE tax_rates SET tax_type = 'KDV' WHERE upper(tax_type) IN ('VAT', 'KDV');
UPDATE tax_rates SET tax_type = 'KONAKLAMA_VERGISI'
    WHERE upper(tax_type) IN ('ACCOMMODATION', 'ACCOMMODATION_TAX', 'CITY_TAX', 'KONAKLAMA', 'KONAKLAMA_VERGISI');
UPDATE tax_rates SET vertical = 'HOTEL'  WHERE upper(vertical) IN ('HOTEL', 'OTEL');
UPDATE tax_rates SET vertical = 'CAR'    WHERE upper(vertical) IN ('CAR', 'ARAÇ', 'ARAC');
UPDATE tax_rates SET vertical = 'FLIGHT' WHERE upper(vertical) IN ('FLIGHT', 'UÇUŞ', 'UCUS');
UPDATE tax_rates SET vertical = 'BUS'    WHERE upper(vertical) IN ('BUS', 'OTOBÜS', 'OTOBUS');
UPDATE tax_rates SET inclusive = TRUE;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM tax_rates WHERE tax_type NOT IN ('KDV', 'KONAKLAMA_VERGISI')
                                          OR vertical NOT IN ('HOTEL', 'CAR', 'FLIGHT', 'BUS')) THEN
        RAISE EXCEPTION 'V3 tax_rates: a row has a tax_type other than KDV/KONAKLAMA_VERGISI or an unknown vertical; fix or delete it by hand, then rerun';
    END IF;
END $$;

ALTER TABLE tax_rates ADD COLUMN note       VARCHAR(300);
ALTER TABLE tax_rates ADD COLUMN created_by VARCHAR(100);
ALTER TABLE tax_rates ADD COLUMN created_at TIMESTAMPTZ NOT NULL DEFAULT now();
ALTER TABLE tax_rates ADD COLUMN updated_by VARCHAR(100);
ALTER TABLE tax_rates ADD COLUMN updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

ALTER TABLE tax_rates ADD CONSTRAINT chk_tax_rates_type CHECK (tax_type IN ('KDV', 'KONAKLAMA_VERGISI'));
ALTER TABLE tax_rates ADD CONSTRAINT chk_tax_rates_vertical CHECK (vertical IN ('HOTEL', 'CAR', 'FLIGHT', 'BUS'));
ALTER TABLE tax_rates ADD CONSTRAINT chk_tax_rates_inclusive CHECK (inclusive);

-- one row per vertical, tax type, scope and start (a missing scope counts as the global scope)
CREATE UNIQUE INDEX uq_tax_rates_start ON tax_rates
    (vertical, tax_type, COALESCE(scope_org_id, '00000000-0000-0000-0000-000000000000'::uuid), valid_from);

-- the sale keeps the tax lines it was priced with, even when the table changes later (section 1.5)
ALTER TABLE promo_reservations ADD COLUMN tax_lines_json TEXT;
