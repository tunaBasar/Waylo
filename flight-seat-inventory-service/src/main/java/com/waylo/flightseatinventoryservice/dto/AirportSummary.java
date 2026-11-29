package com.waylo.flightseatinventoryservice.dto;

/** Subset of flight-service AirportResponse: the IATA code and its IANA time zone. */
public record AirportSummary(String iataCode, String timezone) {}
