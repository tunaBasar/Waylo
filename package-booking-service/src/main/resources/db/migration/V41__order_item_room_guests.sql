-- D121 / PERSONA-FIXES 13: who sleeps in which room of a HOTEL item, [{adults, childrenAges}] as hotel-service split the
-- group at the hold (RoomGroupSplit with the room type's limits). Old rows stay NULL and show nothing.
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS room_guests_json TEXT;
