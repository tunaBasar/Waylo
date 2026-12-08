package com.waylo.flightseatinventoryservice.supplier;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

public final class SupplierDtos {
    private SupplierDtos() {}

    public record OfferSearch(String from, String to, LocalDate date, int adults) {}

    /** One day of the low-fare strip; minPrice/currency null and flights 0 when the day has no sellable offer. */
    public record FareDay(LocalDate date, java.math.BigDecimal minPrice, String currency, int flights) {}

    /** One flown leg (DUFFEL-ADAPTER-CONTRACT.md 2.5). */
    public record Segment(String flightNumber, String carrierName, String carrierIata, String operatingCarrierName,
                          String departureAirport, String arrivalAirport, Instant departureTime, Instant arrivalTime) {}

    /** Bags included per passenger; null when the supplier does not say. */
    public record Baggage(Integer carryOn, Integer checked) {}

    /** Refund or change rule before departure; penaltyTry null when unknown or not allowed. */
    public record FareCondition(Boolean allowed, BigDecimal penaltyTry) {}

    /**
     * totalAmount is per passenger, what each passenger pays; groupTotal = totalAmount x adults. availableSeats is null
     * when the supplier does not say (DUFFEL).
     * The fields after groupTotal are nullable (DUFFEL-ADAPTER-CONTRACT.md 2.5); INTERNAL fills one direct segment.
     * testMode: DUFFEL with a test key, every booking is a test ("Test modu: gerçek bilet kesilmez"); false for INTERNAL.
     */
    public record FlightOffer(String offerId, String supplier, String flightNumber, String airline,
                              String departureAirport, String arrivalAirport, Instant departureTime,
                              Instant arrivalTime, String cabin, String currency, BigDecimal totalAmount,
                              Integer availableSeats, Instant expiresAt, int adults, BigDecimal groupTotal,
                              List<Segment> segments, Integer stops, Integer durationMinutes, String airlineIata,
                              String airlineLogoUrl, String conditionsOfCarriageUrl, Boolean international,
                              Baggage baggage, FareCondition refund, FareCondition change, String supplierCurrency,
                              BigDecimal supplierTotal, BigDecimal fxRate, LocalDate fxDate, Boolean testAirline,
                              List<String> passengerFields, Boolean testMode) {}

    /** Passenger fields after nationality are the DUFFEL ones (DUFFEL-ADAPTER-CONTRACT.md 5); INTERNAL ignores them. */
    public record HoldCommand(String offerId, String seatNumber, String passengerFirstName,
                              String passengerLastName, UUID principalUserId, String idempotencyKey,
                              String orderCorrelationId, String identityType, String identityNumber,
                              String nationality, String passengerGender, LocalDate passengerBirthDate,
                              String passengerEmail, String passengerPhone, String passportNumber,
                              String passportCountry, LocalDate passportExpiry) {

        /** INTERNAL-only command (no DUFFEL passenger fields). */
        public HoldCommand(String offerId, String seatNumber, String passengerFirstName, String passengerLastName,
                           UUID principalUserId, String idempotencyKey, String orderCorrelationId,
                           String identityType, String identityNumber, String nationality) {
            this(offerId, seatNumber, passengerFirstName, passengerLastName, principalUserId, idempotencyKey,
                    orderCorrelationId, identityType, identityNumber, nationality, null, null, null, null, null, null,
                    null);
        }
    }

    /**
     * supplierNetAmount is what we pay the supplier at ticketing in TRY, 0.00 for INTERNAL. The fields after
     * nationality are nullable (DUFFEL-ADAPTER-CONTRACT.md 3.2); ticketNumber holds every e-ticket, comma separated.
     */
    public record FlightHold(UUID holdId, String supplier, String flightNumber, String airline,
                             String departureAirport, String arrivalAirport, Instant departureTime,
                             Instant arrivalTime, String cabin, String seatNumber,
                             String passengerFirstName, String passengerLastName, String currency,
                             BigDecimal totalAmount, BigDecimal supplierNetAmount, String status,
                             Instant expiresAt, String pnr, String ticketNumber, String identityType,
                             String identityNumber, String nationality, String supplierCurrency,
                             BigDecimal supplierAmount, BigDecimal fxRate, Boolean international,
                             List<Segment> segments, String conditionsOfCarriageUrl, Boolean testMode) {}

    /**
     * INTERNAL fills the first five fields. DUFFEL (DUFFEL-ADAPTER-CONTRACT.md 3.5) adds the supplier quote:
     * customerRefundAmount is refundTry, supplierRecoverableAmount is the supplier refund in supplierCurrency.
     */
    public record RefundQuote(UUID holdId, String currency, BigDecimal customerRefundAmount,
                              BigDecimal supplierRecoverableAmount, String rule, String quoteId, String refundTo,
                              Instant expiresAt, String supplierCurrency) {

        public RefundQuote(UUID holdId, String currency, BigDecimal customerRefundAmount,
                           BigDecimal supplierRecoverableAmount, String rule) {
            this(holdId, currency, customerRefundAmount, supplierRecoverableAmount, rule, null, null, null, null);
        }
    }
}
