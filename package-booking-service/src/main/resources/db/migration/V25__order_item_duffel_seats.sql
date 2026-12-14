-- D110 (SEAT-MAP-CONTRACT.md 6.3): Duffel seats on a flight item. seat_number holds every chosen designator joined with
-- " · " ("12A · 14C"), so it grows from 5 to 32 characters.
ALTER TABLE order_items ALTER COLUMN seat_number TYPE VARCHAR(32);
-- TRY amount (hold price, before any discount) of the seats the airline refused at ticketing; the customer gets its share
-- of the charged amount back when the item is settled to the paid supplier. NULL when no seat was refused.
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS seat_refund_amount NUMERIC(12, 2);
