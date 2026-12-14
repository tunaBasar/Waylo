-- D110 (SEAT-MAP-CONTRACT.md 6.3): Duffel seats booked with the hold.
-- seat_services_json: [{segmentIndex, segmentId, flightNumber, designator, serviceId, supplierAmount, tryAmount, refused}].
-- seats_refused: the airline did not confirm a seat at ticketing; its amount goes back to the customer.
ALTER TABLE supplier_holds ADD COLUMN IF NOT EXISTS seat_services_json TEXT;
ALTER TABLE supplier_holds ADD COLUMN IF NOT EXISTS seats_refused BOOLEAN NOT NULL DEFAULT FALSE;
