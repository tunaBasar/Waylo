-- V16 (support block A4, Tuna): "Bana yalnız yazın, aramayın". The customer's own contact preference; Waylo and the
-- company of a case see it next to the case so nobody phones the customer.
ALTER TABLE customers ADD COLUMN written_only BOOLEAN NOT NULL DEFAULT FALSE;
