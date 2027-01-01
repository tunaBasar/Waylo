package com.waylo.packagebookingservice.dto;

import tools.jackson.databind.JsonNode;

import java.time.Instant;
import java.util.List;

/**
 * Flight facts of an order item, present only for FLIGHT items. pnr and ticketNumber appear once ticketed. identityNumber is
 * masked (customer view). airline: carrier name kept at the sale (FLIGHT-AGENT 2 "Taşıyıcı" line), null for older items.
 * DUFFEL-ADAPTER-CONTRACT.md 7: ticketNumbers (every e-ticket; ticketNumber keeps them comma separated), segments
 * [{flightNumber, carrierName, carrierIata, operatingCarrierName, departureAirport, arrivalAirport, departureTime,
 * arrivalTime}] and the carrier's conditionsOfCarriageUrl; null for older items and INTERNAL conditions.
 */
public record FlightItemDetails(String flightNumber, Instant departureAt, Instant arrivalAt, String seatNumber, String passengerFirstName,
                                String passengerLastName, String pnr, String ticketNumber, String supplier,
                                String identityType, String identityNumber, String nationality, String airline,
                                List<String> ticketNumbers, JsonNode segments, String conditionsOfCarriageUrl,
                                JsonNode passengers) {
    /**
     * Without the D112 passengers. passengers (DUFFEL-PASSENGERS-BAGS-CONTRACT.md 3, V27): [{index, firstName, lastName,
     * seats: ["12A"], bags: [{kind, maxWeightKg, quantity, price}]}], null for older items and INTERNAL.
     */
    public FlightItemDetails(String flightNumber, Instant departureAt, Instant arrivalAt, String seatNumber, String passengerFirstName,
                             String passengerLastName, String pnr, String ticketNumber, String supplier,
                             String identityType, String identityNumber, String nationality, String airline,
                             List<String> ticketNumbers, JsonNode segments, String conditionsOfCarriageUrl) {
        this(flightNumber, departureAt, arrivalAt, seatNumber, passengerFirstName, passengerLastName, pnr, ticketNumber, supplier,
                identityType, identityNumber, nationality, airline, ticketNumbers, segments, conditionsOfCarriageUrl, null);
    }

    public FlightItemDetails(String flightNumber, Instant departureAt, Instant arrivalAt, String seatNumber, String passengerFirstName,
                             String passengerLastName, String pnr, String ticketNumber, String supplier,
                             String identityType, String identityNumber, String nationality, String airline) {
        this(flightNumber, departureAt, arrivalAt, seatNumber, passengerFirstName, passengerLastName, pnr, ticketNumber, supplier,
                identityType, identityNumber, nationality, airline, ticketNumber == null ? null
                        : java.util.Arrays.stream(ticketNumber.split(",")).map(String::trim).filter(s -> !s.isEmpty()).toList(),
                null, null);
    }

    public FlightItemDetails(String flightNumber, Instant departureAt, Instant arrivalAt, String seatNumber, String passengerFirstName,
                             String passengerLastName, String pnr, String ticketNumber, String supplier,
                             String identityType, String identityNumber, String nationality) {
        this(flightNumber, departureAt, arrivalAt, seatNumber, passengerFirstName, passengerLastName, pnr, ticketNumber, supplier,
                identityType, identityNumber, nationality, null);
    }

    /**
     * i6 (hog 01.01): the hours a passenger reads at the airports ("2027-02-06T00:55:00") and their zones, taken from the
     * stored segments of flight-seat-inventory (first departure, last arrival); null for older items (clients then read the
     * instants in Turkish time).
     */
    @com.fasterxml.jackson.annotation.JsonProperty("departureLocal")
    public String departureLocal() { return seg(true, "departureLocal"); }

    @com.fasterxml.jackson.annotation.JsonProperty("arrivalLocal")
    public String arrivalLocal() { return seg(false, "arrivalLocal"); }

    @com.fasterxml.jackson.annotation.JsonProperty("departureZone")
    public String departureZone() { return seg(true, "departureZone"); }

    @com.fasterxml.jackson.annotation.JsonProperty("arrivalZone")
    public String arrivalZone() { return seg(false, "arrivalZone"); }

    private String seg(boolean first, String field) {
        if (segments == null || !segments.isArray() || segments.isEmpty()) return null;
        JsonNode s = segments.get(first ? 0 : segments.size() - 1);
        JsonNode v = s == null ? null : s.get(field);
        return v == null || v.isNull() ? null : v.asString();
    }
}
