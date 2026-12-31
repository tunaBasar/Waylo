package com.waylo.hotelservice.dto;

/** Guests of one room in a multi-room stay (PERSONA-FIXES 13.2), in room order. */
public record RoomGuestsResponse(int adults, int children) {
}
