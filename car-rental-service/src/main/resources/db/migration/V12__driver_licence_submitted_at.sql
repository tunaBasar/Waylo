-- Live check 31.12: a licence sent again after a rejection kept its first upload time, so the admin row and the waiting
-- work ("En eskisi ... bekliyor") showed a wrong age. submitted_at is set on every upload; old rows take created_at.
-- driver_licences is not tenant owned (V8, no RLS), nothing to add for row level security.
ALTER TABLE driver_licences ADD COLUMN IF NOT EXISTS submitted_at TIMESTAMPTZ;
UPDATE driver_licences SET submitted_at = created_at WHERE submitted_at IS NULL;
ALTER TABLE driver_licences ALTER COLUMN submitted_at SET NOT NULL;
CREATE INDEX IF NOT EXISTS idx_driver_licences_status_submitted ON driver_licences (status, submitted_at);
