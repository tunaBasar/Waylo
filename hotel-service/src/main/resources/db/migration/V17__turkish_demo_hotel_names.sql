-- The four demo hotels are stored with their Turkish spelling, like the province names of V15
-- ("Waylo Grand Istanbul" -> "Waylo Grand İstanbul"). Only hotels.name changes, and only for rows whose name
-- equals the old ASCII value exactly: every other hotel is left alone. No publication status, content version,
-- revision or audit row is touched.
-- Flyway runs as the table owner (a superuser, RLS is not applied to it); service mode is set anyway so the
-- UPDATE is never filtered out by the row level security policies of V9.
SELECT set_config('app.mode', 'service', true);

UPDATE hotels h
SET name = n.new_name
FROM (VALUES
    ('Waylo Grand Istanbul', 'Waylo Grand İstanbul'),
    ('Waylo Kordon Izmir',   'Waylo Kordon İzmir'),
    ('Waylo Lodge Uzungol',  'Waylo Lodge Uzungöl'),
    ('Kapadokya Tas Ev',     'Kapadokya Taş Ev')
) AS n(old_name, new_name)
WHERE h.name = n.old_name;
