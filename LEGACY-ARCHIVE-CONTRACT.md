# LEGACY-ARCHIVE contract (D76, F2)

User decision 08.12 (K14-B): the 22 legacy hotels without an organisation and the unsellable copies are archived in a
"Waylo Arşiv" organisation, reversibly. Since D48 (30.11) org-less hotels are hidden from the public but still in
the data and in admin lists.

Live data 08.12: 22 hotels with `organization_id` null, all `PUBLISHED` (hidden by D48), among them two copies each of
"Dubai Marina Resort", "London Bridge Suites" and "Le Parisien Hotel"; a third copy of each belongs to organisation
8bb0659b-... with status `SUSPENDED` and zero room types. Organisation status `ARCHIVED` exists in auth-service, hotel
publication status `ARCHIVED` exists in hotel-service.

Rules for the worker: CLAUDE.md Agent working rules; tests written, never run (static checks only through heavy.sh);
edit files only with the edit/write tools; no commit; new Flyway migrations only; Turkish texts with correct letters.
The architect takes a pg_dump of `auth_db` and `hotel_db` before the new images start; the worker never touches the
live database.

## 1. Archive organisation (auth-service)

New migration inserting one organisation with the fixed id `5a1e7a2c-0000-4000-8000-000000000001`, name
"Waylo Arşiv", status `ARCHIVED`, business type `HOTEL`, legal type `COMPANY` (`ON CONFLICT (id) DO NOTHING`). It has
no members. It must not appear in the approval queue, partner onboarding or any public list; the admin organisations
page shows it only under an "Arşiv" filter (add the filter if missing).

## 2. Hotels (hotel-service)

New migration, in this order:
1. Org-less hotels: `organization_id` = the archive id, `publication_status` = `ARCHIVED`.
2. Unsellable org copies: hotels in `SUSPENDED` with zero room types whose name and city equal an archived legacy
   hotel's name and city get `ARCHIVED` (they keep their organisation). Write the rule as a set-based SQL statement,
   not with ids.
3. `ALTER TABLE hotels ALTER COLUMN organization_id SET NOT NULL`.
Code paths that only existed for `organization_id` null (D48 fallbacks, null checks in the public projection and the
admin lists) are removed where they can no longer run; behaviour for real organisations stays the same. A short note in
HOTEL-PUBLICATION-CONTRACT.md explains how to restore an archived hotel (admin moves it to a real organisation and
starts the publication flow again).

## 3. Done when

Migration test on a database with null-org hotels, SUSPENDED copies and normal hotels: right rows archived, others
untouched, NOT NULL in place, re-run safe. Existing hotel-service and auth-service tests updated for the removed null
branches. Admin organisations page unit test for the Arşiv filter.
