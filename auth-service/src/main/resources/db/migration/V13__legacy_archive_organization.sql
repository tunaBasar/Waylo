-- LEGACY-ARCHIVE-CONTRACT.md (D76): one memberless ARCHIVED organisation that owns archived legacy hotels.
-- It never appears in the approval queue, partner onboarding or public lists (status ARCHIVED, no members).
INSERT INTO organizations (id, name, status, business_type, legal_type)
VALUES ('5a1e7a2c-0000-4000-8000-000000000001', 'Waylo Arşiv', 'ARCHIVED', 'HOTEL', 'COMPANY')
ON CONFLICT (id) DO NOTHING;
