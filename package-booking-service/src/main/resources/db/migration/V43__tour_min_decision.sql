-- DECISIONS-3112 8.4: the decision day of a departure's minimum number of participants.
-- Who said "run it anyway" and when, and the two reminders to the agency (3 days before and on the day), each sent once.
ALTER TABLE tour_departures
    ADD COLUMN min_decided_at TIMESTAMPTZ,
    ADD COLUMN min_decided_by UUID,
    ADD COLUMN min_reminder_before_at TIMESTAMPTZ,
    ADD COLUMN min_reminder_day_at TIMESTAMPTZ;

-- the reminder job and the operations list read OPEN departures with a minimum
CREATE INDEX idx_tour_departures_min_open ON tour_departures (start_date)
    WHERE state = 'OPEN' AND min_people IS NOT NULL;
