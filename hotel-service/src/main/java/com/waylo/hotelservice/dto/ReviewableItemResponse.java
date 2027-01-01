package com.waylo.hotelservice.dto;

import java.time.LocalDate;
import java.util.UUID;

public record ReviewableItemResponse(UUID orderItemId, UUID hotelId, String hotelName, String description,
                                     LocalDate checkIn, LocalDate checkOut, String reviewerName) {
    /** reviewerName (D135): the name the review will show ("Ayşe K."), null when the order item has no guest name. */
    public ReviewableItemResponse(UUID orderItemId, UUID hotelId, String hotelName, String description,
                                  LocalDate checkIn, LocalDate checkOut) {
        this(orderItemId, hotelId, hotelName, description, checkIn, checkOut, null);
    }
}
