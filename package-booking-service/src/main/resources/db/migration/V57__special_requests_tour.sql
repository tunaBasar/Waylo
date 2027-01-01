-- D129 for TOUR items (buffalo: the guide's departure list). The vertical check of V45 gets TOUR.
ALTER TABLE order_item_special_requests DROP CONSTRAINT IF EXISTS order_item_special_requests_vertical_check;
ALTER TABLE order_item_special_requests ADD CONSTRAINT order_item_special_requests_vertical_check
    CHECK (vertical IN ('HOTEL', 'CAR', 'BUS', 'TOUR'));
