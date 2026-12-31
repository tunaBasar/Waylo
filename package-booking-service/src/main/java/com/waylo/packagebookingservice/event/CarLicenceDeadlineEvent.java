package com.waylo.packagebookingservice.event;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

import java.time.Instant;
import java.util.UUID;

/** car-rental-service "carLicenceDeadline" on car-rental-events (DECISIONS-3112 2.3). Only the fields package-booking needs. */
@JsonIgnoreProperties(ignoreUnknown = true)
public class CarLicenceDeadlineEvent {
    private UUID eventId;
    /** LICENCE_DEADLINE or LICENCE_CHECK_FAILED. */
    private String reason;
    private UUID rentalId;
    private Instant pickupAt;

    public CarLicenceDeadlineEvent() { }

    public CarLicenceDeadlineEvent(String reason, UUID rentalId) {
        this.reason = reason;
        this.rentalId = rentalId;
    }

    public UUID getEventId() { return eventId; }
    public void setEventId(UUID v) { this.eventId = v; }
    public String getReason() { return reason; }
    public void setReason(String v) { this.reason = v; }
    public UUID getRentalId() { return rentalId; }
    public void setRentalId(UUID v) { this.rentalId = v; }
    public Instant getPickupAt() { return pickupAt; }
    public void setPickupAt(Instant v) { this.pickupAt = v; }
}
