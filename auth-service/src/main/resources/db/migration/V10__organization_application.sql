-- Business application: contact person of the applicant and the moment the application was submitted.
ALTER TABLE organizations ADD COLUMN contact_name VARCHAR(120);
ALTER TABLE organizations ADD COLUMN contact_title VARCHAR(80);
ALTER TABLE organizations ADD COLUMN contact_phone VARCHAR(20);
ALTER TABLE organizations ADD COLUMN submitted_at TIMESTAMPTZ;
