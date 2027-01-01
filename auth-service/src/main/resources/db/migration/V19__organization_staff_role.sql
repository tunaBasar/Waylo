-- BUSINESS-STAFF-CONTRACT (D128): organisation-wide staff of car rental, bus and travel agency partners.
-- The role is only granted with scope ORGANIZATION (scope_id = organization_id, checked by the existing constraint).
-- V2 declared the role list inline (name chosen by Postgres): drop whichever check holds that list.
DO $$
DECLARE c record;
BEGIN
    FOR c IN SELECT conname FROM pg_constraint
             WHERE conrelid = 'role_assignments'::regclass AND contype = 'c'
               AND pg_get_constraintdef(oid) LIKE '%HOTEL_STAFF%' AND pg_get_constraintdef(oid) NOT LIKE '%scope_type%'
    LOOP
        EXECUTE format('ALTER TABLE role_assignments DROP CONSTRAINT %I', c.conname);
    END LOOP;
END $$;
ALTER TABLE role_assignments
    ADD CONSTRAINT chk_role_assignment_role
        CHECK (role IN ('ORGANIZATION_OWNER', 'HOTEL_OWNER', 'HOTEL_MANAGER', 'HOTEL_STAFF', 'ORGANIZATION_STAFF'));
ALTER TABLE role_assignments
    ADD CONSTRAINT chk_organization_staff_scope CHECK (role <> 'ORGANIZATION_STAFF' OR scope_type = 'ORGANIZATION');
