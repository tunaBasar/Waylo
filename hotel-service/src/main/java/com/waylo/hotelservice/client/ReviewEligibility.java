package com.waylo.hotelservice.client;

import java.time.LocalDate;
import java.util.UUID;

/** package-booking-service answer for GET /internal/orders/items/{id}/review-eligibility. */
public record ReviewEligibility(UUID orderItemId, boolean eligible, String reason, UUID customerId, UUID fulfillmentRef,
                                UUID supplierOrganizationId, String description, LocalDate checkIn, LocalDate checkOut,
                                String guestFirstName, String guestLastName) {
    /** Before the guest name (D135); older package-booking answers leave it null. */
    public ReviewEligibility(UUID orderItemId, boolean eligible, String reason, UUID customerId, UUID fulfillmentRef,
                             UUID supplierOrganizationId, String description, LocalDate checkIn, LocalDate checkOut) {
        this(orderItemId, eligible, reason, customerId, fulfillmentRef, supplierOrganizationId, description, checkIn, checkOut,
                null, null);
    }
}
