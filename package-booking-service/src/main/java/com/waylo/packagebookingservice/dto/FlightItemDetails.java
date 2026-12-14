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
}
