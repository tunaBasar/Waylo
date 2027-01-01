-- V19 (COMPANY-CUSTOMERS-CONTRACT 6.1, D152): the offer hotel chosen from the Waylo catalogue keeps its hotel id, so the
-- offer page links to the hotel's page. NULL = typed by hand (no link). No foreign key: hotels live in hotel-service.
ALTER TABLE group_offers ADD COLUMN hotel_id UUID;
