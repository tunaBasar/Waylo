package com.waylo.hotelservice.dto;

import java.util.List;

/**
 * D121 / PERSONA-FIXES 13: who sleeps in one room of a held stay, in room order. The child counts come from
 * RoomGroupSplit with the room type's limits; the ages are handed out in the order the customer gave them, room by room.
 */
public record RoomGuestAgesResponse(int adults, List<Integer> childrenAges) {
}
