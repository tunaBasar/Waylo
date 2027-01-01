-- D145: split by number of people. How many people of the party a payer pays for (1 to 9, default 1); the share amount
-- is total x parts / sum of parts, rounded down to the kuruş, the rest to the owner (order_split_shares.amount keeps it).
ALTER TABLE order_split_shares ADD COLUMN parts SMALLINT NOT NULL DEFAULT 1 CHECK (parts BETWEEN 1 AND 9);
