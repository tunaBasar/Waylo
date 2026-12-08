-- FLIGHT-AGENT-CONTRACT.md 1.4 and 2: a flight item cancelled by the airline or Waylo (its service fee is refunded, unlike a
-- customer cancel) and the carrier name kept at the sale for the "Taşıyıcı" line (flight number prefix is only a fallback).
ALTER TABLE order_items ADD COLUMN carrier_cancelled BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE order_items ADD COLUMN airline_name VARCHAR(100);
