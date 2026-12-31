package com.waylo.packagebookingservice.event;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

import java.time.Instant;
import java.util.UUID;

/** car-rental-service "carRentalReturned" on car-rental-events (DECISIONS-3112 1.4). Only the fields needed here. */
@JsonIgnoreProperties(ignoreUnknown = true)
public class CarRentalReturnedEvent {
    private String eventId;
    private UUID rentalId;
    private int recordVersion;
    private Instant returnedAt;
    private Instant pickedUpAt;

    public CarRentalReturnedEvent() { }

    public CarRentalReturnedEvent(UUID rentalId, int recordVersion, Instant pickedUpAt) {
        this.rentalId = rentalId;
        this.recordVersion = recordVersion;
        this.pickedUpAt = pickedUpAt;
    }

    public String getEventId() { return eventId; }
    public void setEventId(String v) { this.eventId = v; }
    public UUID getRentalId() { return rentalId; }
    public void setRentalId(UUID v) { this.rentalId = v; }
    public int getRecordVersion() { return recordVersion; }
    public void setRecordVersion(int v) { this.recordVersion = v; }
    public Instant getReturnedAt() { return returnedAt; }
    public void setReturnedAt(Instant v) { this.returnedAt = v; }
    public Instant getPickedUpAt() { return pickedUpAt; }
    public void setPickedUpAt(Instant v) { this.pickedUpAt = v; }
}
