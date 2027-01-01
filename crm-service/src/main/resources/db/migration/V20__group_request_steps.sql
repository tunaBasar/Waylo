-- V20 (COMPANY-CUSTOMERS-CONTRACT 6.3, D152): the steps after acceptance that operations tick by hand. Moves no money:
-- "Kapora alındı" only records that operations saw the deposit. Accepted comes from the offer, the passenger list from
-- the real list, so they have no column.
ALTER TABLE group_requests ADD COLUMN contract_sent_at    TIMESTAMPTZ;
ALTER TABLE group_requests ADD COLUMN deposit_received_at TIMESTAMPTZ;
ALTER TABLE group_requests ADD COLUMN confirmed_at        TIMESTAMPTZ;
