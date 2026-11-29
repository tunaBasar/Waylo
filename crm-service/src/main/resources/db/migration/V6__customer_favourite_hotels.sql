-- V6: favourite hotels (customer_id/hotel_id are cross-service references, no FK).
CREATE TABLE customer_favourite_hotels (
    customer_id UUID        NOT NULL,
    hotel_id    UUID        NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (customer_id, hotel_id)
);
CREATE INDEX idx_favourite_hotels_customer ON customer_favourite_hotels (customer_id, created_at DESC);
