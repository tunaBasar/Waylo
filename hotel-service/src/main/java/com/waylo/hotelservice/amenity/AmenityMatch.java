package com.waylo.hotelservice.amenity;

import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Result of the amenity filter (D123 5.4): the hotels that have every chosen code, and, when a room level code was
 * chosen, the active room types per hotel that have every chosen room level code. In a dated search only offers of
 * those room types count, so the shown price always belongs to a matching room.
 */
public record AmenityMatch(Set<UUID> hotelIds, Map<UUID, Set<UUID>> roomTypesByHotel) {

    public boolean allowsHotel(UUID hotelId) {
        return hotelIds.contains(hotelId);
    }

    /** True when no room level code was chosen, or the room type has all of them. */
    public boolean allowsRoomType(UUID hotelId, UUID roomTypeId) {
        return roomTypesByHotel == null || roomTypesByHotel.getOrDefault(hotelId, Set.of()).contains(roomTypeId);
    }
}
