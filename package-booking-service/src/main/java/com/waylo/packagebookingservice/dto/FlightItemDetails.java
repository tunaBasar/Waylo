package com.waylo.packagebookingservice.dto;

import java.time.Instant;

/**
 * Flight facts of an order item, present only for FLIGHT items. pnr and ticketNumber appear once ticketed. identityNumber is
 * masked (customer view). airline: carrier name kept at the sale (FLIGHT-AGENT 2 "Taşıyıcı" line), null for older items.
 */
public record FlightItemDetails(String flightNumber, Instant departureAt, Instant arrivalAt, String seatNumber, String passengerFirstName,
                                String passengerLastName, String pnr, String ticketNumber, String supplier,
                                String identityType, String identityNumber, String nationality, String airline) {
    public FlightItemDetails(String flightNumber, Instant departureAt, Instant arrivalAt, String seatNumber, String passengerFirstName,
                             String passengerLastName, String pnr, String ticketNumber, String supplier,
                             String identityType, String identityNumber, String nationality) {
        this(flightNumber, departureAt, arrivalAt, seatNumber, passengerFirstName, passengerLastName, pnr, ticketNumber, supplier,
                identityType, identityNumber, nationality, null);
    }
}
