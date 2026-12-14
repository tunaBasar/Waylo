-- D112 (DUFFEL-PASSENGERS-BAGS-CONTRACT.md 3): one Duffel flight item carries every adult. seat_number joins the seats of
-- all passengers ("12A · 12B · 3C · 3D", up to 9 adults x 2 segments), so it grows from 32 to 200 characters.
-- seat_refund_amount (V25) now covers every refused extra service (seats and bags).
ALTER TABLE order_items ALTER COLUMN seat_number TYPE VARCHAR(200);
