-- D133 (HOTEL-ARRIVALS-CONTRACT): guest details of a hotel's own sale. All optional, old rows stay valid.
-- guest_name, guest_phone and note are personal data: cleared 30 days after check-out (OwnSaleGuestDataPurgeJob), the
-- same period as the group passenger lists (crm GroupPassengerService).
ALTER TABLE hotel_own_sales
    ADD COLUMN guest_phone VARCHAR(30),
    ADD COLUMN persons INT CHECK (persons BETWEEN 1 AND 60),
    ADD COLUMN source VARCHAR(20) CHECK (source IN ('PHONE', 'WHATSAPP', 'WALK_IN', 'OTHER_SITE')),
    ADD COLUMN updated_at TIMESTAMP,
    ADD COLUMN guest_data_cleared_at TIMESTAMP;

CREATE INDEX idx_own_sales_purge ON hotel_own_sales (check_out) WHERE guest_data_cleared_at IS NULL;
