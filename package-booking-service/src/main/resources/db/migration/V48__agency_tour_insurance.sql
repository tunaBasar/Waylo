-- TOUR-TRUST-CONTRACT 1 (D135): the compulsory package tour insurance (1618 sayılı Kanun m.12, Seyahat Acentaları
-- Yönetmeliği m.44) is a third agency document next to the TÜRSAB certificate and the tax certificate: insurer, policy
-- number (document_number), valid from and valid until, reviewed by operations like the others.
ALTER TABLE agency_documents DROP CONSTRAINT IF EXISTS agency_documents_type_check;
ALTER TABLE agency_documents ADD CONSTRAINT agency_documents_type_check
    CHECK (type IN ('TURSAB_CERTIFICATE', 'TAX_CERTIFICATE', 'PACKAGE_TOUR_INSURANCE'));
ALTER TABLE agency_documents ADD COLUMN IF NOT EXISTS insurer VARCHAR(120);
ALTER TABLE agency_documents ADD COLUMN IF NOT EXISTS valid_from DATE;
ALTER TABLE agency_documents ADD CONSTRAINT agency_documents_insurance_fields CHECK (type <> 'PACKAGE_TOUR_INSURANCE'
    OR (insurer IS NOT NULL AND valid_from IS NOT NULL AND valid_until IS NOT NULL AND valid_until >= valid_from));

-- What the buyer of a TOUR item was shown at the sale (insurance, later price lines, rooms, hotel, meals), JSON, read
-- only by the order and its document. Old rows stay NULL and show what they showed before.
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS tour_sale_json TEXT;
