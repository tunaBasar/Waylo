package com.waylo.packagebookingservice.arrivals;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/**
 * D133 (HOTEL-ARRIVALS-CONTRACT): one Waylo stay on the hotel's "Gelenler" list. No amount: the reception needs "paid",
 * not the price. {@code roomGuests} is the stored JSON of who sleeps in which room (D121), sent raw.
 * y6: {@code bookerName} is the customer's display name ("Barış K.") when the order holds no guest name, so no row is
 * nameless; the customer id itself never leaves the service.
 */
public record HotelArrivalRow(
        UUID orderItemId, UUID orderId, String description, LocalDate checkIn, LocalDate checkOut,
        String guestFirstName, String guestLastName, Integer adults, Integer childrenCount, int quantity,
        @com.fasterxml.jackson.annotation.JsonRawValue String roomGuests, String voucherStatus, Instant redeemedAt,
        @com.fasterxml.jackson.annotation.JsonIgnore UUID customerId, String bookerName) {

    /** The JPQL constructor expression (no booker name yet). */
    public HotelArrivalRow(UUID orderItemId, UUID orderId, String description, LocalDate checkIn, LocalDate checkOut,
                           String guestFirstName, String guestLastName, Integer adults, Integer childrenCount, int quantity,
                           String roomGuests, String voucherStatus, Instant redeemedAt, UUID customerId) {
        this(orderItemId, orderId, description, checkIn, checkOut, guestFirstName, guestLastName, adults, childrenCount, quantity,
                roomGuests, voucherStatus, redeemedAt, customerId, null);
    }

    boolean hasGuestName() {
        return (guestFirstName != null && !guestFirstName.isBlank()) || (guestLastName != null && !guestLastName.isBlank());
    }

    HotelArrivalRow withBooker(String name) {
        return new HotelArrivalRow(orderItemId, orderId, description, checkIn, checkOut, guestFirstName, guestLastName, adults,
                childrenCount, quantity, roomGuests, voucherStatus, redeemedAt, customerId, name);
    }
}
