-- fox 08.12 (DUFFEL-ADAPTER-CONTRACT.md 3.3): a DUFFEL ticket whose first try ended TICKETING_UNKNOWN stays PENDING (escrow
-- HELD) until the seat service reports TICKETED or FAILED. NULL for every other item.
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS ticketing_status VARCHAR(20);
ALTER TABLE order_items ADD CONSTRAINT chk_item_ticketing_status
    CHECK (ticketing_status IS NULL OR ticketing_status IN ('PENDING', 'TICKETED', 'FAILED'));
-- DUFFEL items have no voucher: the loyalty "redeemed" event is published 24 h after departure, once (hourly job).
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS earn_event_published_at TIMESTAMPTZ;
-- fox 08.12: a DUFFEL item booked with a test key is a test booking ("Test modu: gerçek bilet kesilmez").
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS test_mode BOOLEAN NOT NULL DEFAULT FALSE;
