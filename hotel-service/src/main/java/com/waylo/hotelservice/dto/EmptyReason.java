package com.waylo.hotelservice.dto;

import java.time.LocalDate;

/**
 * Why an availability search returned no offers. {@code date} is the first affected night
 * (NO_STOCK, NO_PRICE_FOR_OCCUPANCY) and is null for NO_ROOM_TYPE_FOR_GROUP.
 * For NO_ROOM_TYPE_FOR_GROUP (PERSONA-FIXES 9.2) {@code largestRoomGuests} is the most guests one active room
 * type takes and {@code freeRooms} the rooms free on every night of the stay (all room types); null otherwise.
 * {@code roomsNeeded} (13.3) is the fewest rooms (at most 10, at most the adults) with which an active room type fits
 * the group, null when no number helps.
 */
public record EmptyReason(String code, LocalDate date, Integer largestRoomGuests, Integer freeRooms,
                          Integer roomsNeeded) {
    public static final String NO_STOCK = "NO_STOCK";
    public static final String NO_PRICE_FOR_OCCUPANCY = "NO_PRICE_FOR_OCCUPANCY";
    public static final String NO_ROOM_TYPE_FOR_GROUP = "NO_ROOM_TYPE_FOR_GROUP";

    public EmptyReason(String code, LocalDate date) {
        this(code, date, null, null, null);
    }

    public EmptyReason(String code, LocalDate date, Integer largestRoomGuests, Integer freeRooms) {
        this(code, date, largestRoomGuests, freeRooms, null);
    }
}
