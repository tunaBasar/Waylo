-- V52 (CHANGE-DATE-CONTRACT, D138): "Tarihi değiştir" on a paid order. One row links the old item to the new order so a closed
-- page keeps "Eski rezervasyonunuz hâlâ geçerli". Nothing moves by itself: the customer presses each step; the old item is cancelled
-- only through the existing item cancel with its refund. Not tenant owned (same as orders, see V12): the service checks the customer.
CREATE TABLE date_changes (
    id            UUID         PRIMARY KEY,
    customer_id   UUID         NOT NULL,
    old_order_id  UUID         NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
    old_item_id   UUID         NOT NULL,
    new_order_id  UUID         NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
    status        VARCHAR(12)  NOT NULL DEFAULT 'STARTED',
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    version       BIGINT       NOT NULL DEFAULT 0,
    CONSTRAINT ck_date_changes_status CHECK (status IN ('STARTED', 'DONE', 'KEPT', 'ABANDONED'))
);
-- one open change per old item, and a new order belongs to one change only
CREATE UNIQUE INDEX uq_date_changes_open_item ON date_changes (old_item_id) WHERE status = 'STARTED';
CREATE UNIQUE INDEX uq_date_changes_new_order ON date_changes (new_order_id);
CREATE INDEX idx_date_changes_customer ON date_changes (customer_id, created_at DESC);
