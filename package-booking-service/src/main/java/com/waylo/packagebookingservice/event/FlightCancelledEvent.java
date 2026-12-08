package com.waylo.packagebookingservice.event;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

import java.time.Instant;
import java.util.UUID;

/** flight-service "flightCancelled" (FLIGHT-AGENT 1.4 trigger). Only the fields package-booking needs. */
@JsonIgnoreProperties(ignoreUnknown = true)
public class FlightCancelledEvent {
    private UUID eventId;
    private UUID flightId;
    private String flightNumber;
    private Instant departureTime;

    public FlightCancelledEvent() { }

    public FlightCancelledEvent(UUID flightId, String flightNumber, Instant departureTime) {
        this.flightId = flightId;
        this.flightNumber = flightNumber;
        this.departureTime = departureTime;
    }

    public UUID getEventId() { return eventId; }
    public void setEventId(UUID eventId) { this.eventId = eventId; }
    public UUID getFlightId() { return flightId; }
    public void setFlightId(UUID flightId) { this.flightId = flightId; }
    public String getFlightNumber() { return flightNumber; }
    public void setFlightNumber(String flightNumber) { this.flightNumber = flightNumber; }
    public Instant getDepartureTime() { return departureTime; }
    public void setDepartureTime(Instant departureTime) { this.departureTime = departureTime; }
}
