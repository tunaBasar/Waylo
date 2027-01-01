package com.waylo.flightseatinventoryservice.dto;

import java.time.Instant;
import java.util.List;

/** flight-service GET /api/flights/city-connections (D141): own flights of one city, out on outDate and back on backDate. */
public record CityConnections(List<CityFlight> out, List<CityFlight> back) {

    public record CityFlight(String flightNumber, String airline, String fromCode, String fromCity, String toCode, String toCity,
                             Instant departureTime, Instant arrivalTime, String arrivalTimezone, String departureTimezone,
                             String status) { }
}
