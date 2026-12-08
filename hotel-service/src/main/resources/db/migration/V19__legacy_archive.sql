-- LEGACY-ARCHIVE-CONTRACT.md (D76, K14-B): legacy hotels without an organisation and their unsellable copies are
-- archived (reversible, see HOTEL-PUBLICATION-CONTRACT.md "Restoring an archived legacy hotel"), then
-- organization_id becomes NOT NULL. Re-run safe: every statement only touches rows that are not archived yet.
-- 5a1e7a2c-0000-4000-8000-000000000001 is the "Waylo Arşiv" organisation created by auth-service V13.

-- hotels and decisions are FORCE RLS tables: run as the service so the owner role is not filtered out (transaction local).
SELECT set_config('app.mode', 'service', true);

-- 1. Hotels without an organisation move to the archive organisation and become ARCHIVED.
WITH moved AS (
    UPDATE hotels
       SET organization_id    = '5a1e7a2c-0000-4000-8000-000000000001',
           publication_status = 'ARCHIVED',
           updated_at         = now()
     WHERE organization_id IS NULL
    RETURNING id
)
INSERT INTO hotel_publication_decisions
       (id, hotel_id, organization_id, request_id, decision, from_status, to_status, actor_user_id, actor_role, reason)
SELECT gen_random_uuid(), id, '5a1e7a2c-0000-4000-8000-000000000001', NULL, 'MIGRATION', NULL, 'ARCHIVED', NULL, 'SYSTEM',
       'V19 legacy archive: hotel without organisation moved to Waylo Arşiv'
  FROM moved;

-- 2. Unsellable copies: SUSPENDED, no room types, same name and city as an archived legacy hotel.
--    They keep their organisation.
WITH copies AS (
    UPDATE hotels h
       SET publication_status = 'ARCHIVED',
           updated_at         = now()
     WHERE h.publication_status = 'SUSPENDED'
       AND h.organization_id <> '5a1e7a2c-0000-4000-8000-000000000001'
       AND NOT EXISTS (SELECT 1 FROM room_types rt WHERE rt.hotel_id = h.id)
       AND EXISTS (SELECT 1 FROM hotels legacy
                    WHERE legacy.organization_id = '5a1e7a2c-0000-4000-8000-000000000001'
                      AND legacy.publication_status = 'ARCHIVED'
                      AND legacy.name = h.name
                      AND legacy.city = h.city)
    RETURNING h.id, h.organization_id
)
INSERT INTO hotel_publication_decisions
       (id, hotel_id, organization_id, request_id, decision, from_status, to_status, actor_user_id, actor_role, reason)
SELECT gen_random_uuid(), id, organization_id, NULL, 'MIGRATION', 'SUSPENDED', 'ARCHIVED', NULL, 'SYSTEM',
       'V19 legacy archive: unsellable copy of an archived legacy hotel'
  FROM copies;

-- 3. Every hotel now has an owner.
ALTER TABLE hotels ALTER COLUMN organization_id SET NOT NULL;
