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
                              String passportCountry, LocalDate passportExpiry, List<SeatChoice> seats) {

        /** Without seats (DUFFEL-ADAPTER-CONTRACT.md 5 fields only). */
        public HoldCommand(String offerId, String seatNumber, String passengerFirstName,
                           String passengerLastName, UUID principalUserId, String idempotencyKey,
                           String orderCorrelationId, String identityType, String identityNumber,
                           String nationality, String passengerGender, LocalDate passengerBirthDate,
                           String passengerEmail, String passengerPhone, String passportNumber,
                           String passportCountry, LocalDate passportExpiry) {
            this(offerId, seatNumber, passengerFirstName, passengerLastName, principalUserId, idempotencyKey,
                    orderCorrelationId, identityType, identityNumber, nationality, passengerGender, passengerBirthDate,
                    passengerEmail, passengerPhone, passportNumber, passportCountry, passportExpiry, null);
        }

        public List<SeatChoice> seatsOrEmpty() { return seats == null ? List.of() : seats; }

        /** INTERNAL-only command (no DUFFEL passenger fields). */
        public HoldCommand(String offerId, String seatNumber, String passengerFirstName, String passengerLastName,
                           UUID principalUserId, String idempotencyKey, String orderCorrelationId,
                           String identityType, String identityNumber, String nationality) {
            this(offerId, seatNumber, passengerFirstName, passengerLastName, principalUserId, idempotencyKey,
                    orderCorrelationId, identityType, identityNumber, nationality, null, null, null, null, null, null,
                    null, null);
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
                             List<Segment> segments, String conditionsOfCarriageUrl, Boolean testMode,
                             List<HeldSeat> seats, BigDecimal seatsAmount, Boolean seatsRefused,
                             BigDecimal seatsRefundAmount) {

        /** Without Duffel seats (INTERNAL, or a Duffel hold without seat choice). */
        public FlightHold(UUID holdId, String supplier, String flightNumber, String airline,
                          String departureAirport, String arrivalAirport, Instant departureTime,
                          Instant arrivalTime, String cabin, String seatNumber,
                          String passengerFirstName, String passengerLastName, String currency,
                          BigDecimal totalAmount, BigDecimal supplierNetAmount, String status,
                          Instant expiresAt, String pnr, String ticketNumber, String identityType,
                          String identityNumber, String nationality, String supplierCurrency,
                          BigDecimal supplierAmount, BigDecimal fxRate, Boolean international,
                          List<Segment> segments, String conditionsOfCarriageUrl, Boolean testMode) {
            this(holdId, supplier, flightNumber, airline, departureAirport, arrivalAirport, departureTime, arrivalTime,
                    cabin, seatNumber, passengerFirstName, passengerLastName, currency, totalAmount, supplierNetAmount,
                    status, expiresAt, pnr, ticketNumber, identityType, identityNumber, nationality, supplierCurrency,
                    supplierAmount, fxRate, international, segments, conditionsOfCarriageUrl, testMode, null, null, null,
                    null);
        }
    }

    // ---------- Duffel seat map (SEAT-MAP-CONTRACT.md 6.2, 6.3) ----------

    /** One chosen seat of a hold request: at most one per segment. */
    public record SeatChoice(Integer segmentIndex, String designator) {}

    /** A seat booked with the hold; price in TRY (0.00 free). refused: the airline did not confirm it at ticketing. */
    public record HeldSeat(int segmentIndex, String flightNumber, String designator, BigDecimal price, Boolean refused) {}

    public record SeatMap(String offerId, String currency, List<SeatMapSegment> segments) {}

    public record SeatMapSegment(int segmentIndex, String flightNumber, String departureAirport, String arrivalAirport,
                                 List<SeatCabin> cabins) {}

    public record SeatCabin(String cabinClass, Integer deck, Integer aisles, Integer wingFirstRow, Integer wingLastRow,
                            List<SeatRow> rows) {}

    public record SeatRow(Integer number, boolean exitRow, List<List<SeatElement>> sections) {}

    /**
     * One cell. A SEAT has every field (price null when not available); other types are written as {"type": ...} only.
     */
    public record SeatElement(String type, String designator, Boolean available, BigDecimal price, String name,
                              List<String> disclosures) {
        public static SeatElement of(String type) { return new SeatElement(type, null, null, null, null, null); }

        @com.fasterxml.jackson.annotation.JsonValue
        public java.util.Map<String, Object> json() {
            java.util.Map<String, Object> m = new java.util.LinkedHashMap<>();
            m.put("type", type);
            if ("SEAT".equals(type)) {
                m.put("designator", designator);
                m.put("available", available);
                m.put("price", price);
                m.put("name", name);
                m.put("disclosures", disclosures == null ? List.of() : disclosures);
            }
            return m;
        }
    }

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
