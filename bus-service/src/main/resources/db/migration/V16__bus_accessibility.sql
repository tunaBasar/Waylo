-- y2 (01.01.2027): what the company states per bus for a wheelchair user. YES, NO or NULL (not stated). Waylo shows the
-- statement only and promises nothing beyond it. V16 (goc.py, buffalo; V15 is lane istek's pet rule).
ALTER TABLE buses ADD COLUMN IF NOT EXISTS wheelchair_space VARCHAR(3) CHECK (wheelchair_space IN ('YES', 'NO'));
ALTER TABLE buses ADD COLUMN IF NOT EXISTS ramp_or_lift VARCHAR(3) CHECK (ramp_or_lift IN ('YES', 'NO'));
