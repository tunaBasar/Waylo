-- PERSONA-FIXES-CONTRACT 5.2 and 5.7: the last admin decision on an organization (return, suspend, approve) with its
-- reason, who made it and when. The applicant sees the reason of a returned or suspended application.
ALTER TABLE organizations ADD COLUMN status_reason VARCHAR(500);
ALTER TABLE organizations ADD COLUMN status_changed_by UUID;
ALTER TABLE organizations ADD COLUMN status_changed_at TIMESTAMPTZ;
