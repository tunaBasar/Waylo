-- BUS-COMPLIANCE-CONTRACT.md section 10.2 (d): the e-ticket shows the carrier's address. The carrier (partner company) enters
-- it in its bus settings; the organisation record in auth-service has no address. No row or no address = the line is left out.
ALTER TABLE organization_settings ADD COLUMN address VARCHAR(500);
