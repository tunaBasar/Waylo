package com.waylo.packagebookingservice.arrivals;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/**
 * D133 (HOTEL-ARRIVALS-CONTRACT): one Waylo stay on the hotel's "Gelenler" list. No amount: the reception needs "paid",
 * not the price. {@code roomGuests} is the stored JSON of who sleeps in which room (D121), sent raw.
 */
public record HotelArrivalRow(
        UUID orderItemId, UUID orderId, String description, LocalDate checkIn, LocalDate checkOut,
        String guestFirstName, String guestLastName, Integer adults, Integer childrenCount, int quantity,
        @com.fasterxml.jackson.annotation.JsonRawValue String roomGuests, String voucherStatus, Instant redeemedAt) {}
