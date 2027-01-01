-- D148: the hotel of the order item a case is about, so a hotel-scoped employee (HOTEL_STAFF, HOTEL_MANAGER of hotel A)
-- sees only the cases of his hotel. Null for cases without a hotel item and for cases opened before D148: those stay
-- visible to the organization-wide roles only (fail closed for hotel roles).
ALTER TABLE support_cases ADD COLUMN IF NOT EXISTS hotel_id UUID;
CREATE INDEX IF NOT EXISTS idx_support_cases_org_hotel ON support_cases (supplier_organization_id, hotel_id);
