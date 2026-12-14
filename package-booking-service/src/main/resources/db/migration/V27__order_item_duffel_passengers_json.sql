-- D112 (DUFFEL-PASSENGERS-BAGS-CONTRACT.md 3): the Duffel passengers of a flight item with their seats and bags, filled
-- from the hold: [{index, firstName, lastName, seats: ["12A"], bags: [{kind, maxWeightKg, quantity, price}]}].
-- NULL for older items and INTERNAL flights.
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS duffel_passengers_json TEXT;
