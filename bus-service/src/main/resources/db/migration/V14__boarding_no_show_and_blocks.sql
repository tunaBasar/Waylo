-- BUS-BOARDING-CONTRACT 1/3 (z1 01.01.2027): "Gelmedi" next to "Bindi", and seats the company sold itself (seat blocks)
-- are ticked too. Information for the company only: no payment, refund, earning or the order NO_SHOW job reads these.
ALTER TABLE tickets ADD COLUMN no_show_at TIMESTAMPTZ;
ALTER TABLE tickets ADD COLUMN no_show_by UUID;
ALTER TABLE tickets ADD CONSTRAINT chk_tickets_no_show CHECK ((no_show_at IS NULL) = (no_show_by IS NULL));
ALTER TABLE tickets ADD CONSTRAINT chk_tickets_boarded_or_no_show CHECK (boarded_at IS NULL OR no_show_at IS NULL);

ALTER TABLE seat_blocks ADD COLUMN boarded_at TIMESTAMPTZ;
ALTER TABLE seat_blocks ADD COLUMN boarded_by UUID;
ALTER TABLE seat_blocks ADD COLUMN no_show_at TIMESTAMPTZ;
ALTER TABLE seat_blocks ADD COLUMN no_show_by UUID;
ALTER TABLE seat_blocks ADD CONSTRAINT chk_seat_blocks_boarded CHECK ((boarded_at IS NULL) = (boarded_by IS NULL));
ALTER TABLE seat_blocks ADD CONSTRAINT chk_seat_blocks_no_show CHECK ((no_show_at IS NULL) = (no_show_by IS NULL));
ALTER TABLE seat_blocks ADD CONSTRAINT chk_seat_blocks_boarded_or_no_show CHECK (boarded_at IS NULL OR no_show_at IS NULL);
