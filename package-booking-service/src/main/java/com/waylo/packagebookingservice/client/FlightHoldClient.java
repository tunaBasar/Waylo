package com.waylo.packagebookingservice.client;

import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.*;
import tools.jackson.databind.JsonNode;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

@FeignClient(name = "flight-seat-inventory-service", contextId = "flightHoldClient", path = "/internal/flight-holds",
        configuration = FlightHoldFeignConfig.class)
public interface FlightHoldClient {
    @PostMapping Envelope<HoldDto> hold(@RequestBody HoldRequest request);
    @PostMapping("/{holdId}/confirm") Envelope<HoldDto> confirm(@PathVariable("holdId") UUID holdId);
    @PostMapping("/{holdId}/release") Envelope<HoldDto> release(@PathVariable("holdId") UUID holdId);
    @PostMapping("/{holdId}/extend") Envelope<Object> extend(@PathVariable("holdId") UUID holdId, @RequestBody ExtendRequest request);
    record ExtendRequest(Instant until) {}

    /** DUFFEL-ADAPTER-CONTRACT.md 3.5: a fresh airline cancellation quote of a ticketed DUFFEL item. */
    @GetMapping("/{holdId}/refund-quote") Envelope<RefundQuoteDto> refundQuote(@PathVariable("holdId") UUID holdId);
    /** Confirms exactly this quote; 409 REFUND_QUOTE_EXPIRED when expired or replaced. */
    @PostMapping("/{holdId}/refund-quote/{quoteId}/confirm")
    Envelope<RefundQuoteDto> confirmRefund(@PathVariable("holdId") UUID holdId, @PathVariable("quoteId") String quoteId);

    /** Passenger fields of DUFFEL offers (DUFFEL-ADAPTER-CONTRACT.md 5); all null for INTERNAL offers. */
    record PassengerData(String passengerGender, LocalDate passengerBirthDate, String passengerEmail, String passengerPhone,
                         String passportNumber, String passportCountry, LocalDate passportExpiry) {
        public static final PassengerData NONE = new PassengerData(null, null, null, null, null, null, null);
    }

    record HoldRequest(String offerId, String seatNumber, String passengerFirstName, String passengerLastName,
                       UUID principalUserId, String idempotencyKey, String orderCorrelationId,
                       String identityType, String identityNumber, String nationality, String passengerGender,
                       LocalDate passengerBirthDate, String passengerEmail, String passengerPhone, String passportNumber,
                       String passportCountry, LocalDate passportExpiry,
                       java.util.List<com.waylo.packagebookingservice.dto.SeatChoice> seats,
                       java.util.List<com.waylo.packagebookingservice.dto.DuffelPassenger> passengers,
                       java.util.List<com.waylo.packagebookingservice.dto.BagChoice> bags, String passengerType) {
        /** Before D124: no passengerType (the seat service reads null as ADULT). */
        public HoldRequest(String offerId, String seatNumber, String passengerFirstName, String passengerLastName,
                           UUID principalUserId, String idempotencyKey, String orderCorrelationId,
                           String identityType, String identityNumber, String nationality, String passengerGender,
                           LocalDate passengerBirthDate, String passengerEmail, String passengerPhone, String passportNumber,
                           String passportCountry, LocalDate passportExpiry,
                           java.util.List<com.waylo.packagebookingservice.dto.SeatChoice> seats,
                           java.util.List<com.waylo.packagebookingservice.dto.DuffelPassenger> passengers,
                           java.util.List<com.waylo.packagebookingservice.dto.BagChoice> bags) {
            this(offerId, seatNumber, passengerFirstName, passengerLastName, principalUserId, idempotencyKey,
                    orderCorrelationId, identityType, identityNumber, nationality, passengerGender, passengerBirthDate,
                    passengerEmail, passengerPhone, passportNumber, passportCountry, passportExpiry, seats, passengers,
                    bags, null);
        }

        /** FLIGHT-CHILDREN-CONTRACT.md 8: ADULT or CHILD of an INTERNAL passenger hold (only the type, no age). */
        public HoldRequest withPassengerType(String type) {
            return new HoldRequest(offerId, seatNumber, passengerFirstName, passengerLastName, principalUserId,
                    idempotencyKey, orderCorrelationId, identityType, identityNumber, nationality, passengerGender,
                    passengerBirthDate, passengerEmail, passengerPhone, passportNumber, passportCountry, passportExpiry,
                    seats, passengers, bags, type);
        }

        /** Without the D112 passengers list and bags. */
        public HoldRequest(String offerId, String seatNumber, String passengerFirstName, String passengerLastName,
                           UUID principalUserId, String idempotencyKey, String orderCorrelationId,
                           String identityType, String identityNumber, String nationality, String passengerGender,
                           LocalDate passengerBirthDate, String passengerEmail, String passengerPhone, String passportNumber,
                           String passportCountry, LocalDate passportExpiry,
                           java.util.List<com.waylo.packagebookingservice.dto.SeatChoice> seats) {
            this(offerId, seatNumber, passengerFirstName, passengerLastName, principalUserId, idempotencyKey,
                    orderCorrelationId, identityType, identityNumber, nationality, passengerGender, passengerBirthDate,
                    passengerEmail, passengerPhone, passportNumber, passportCountry, passportExpiry, seats, null, null);
        }

        /** DUFFEL-PASSENGERS-BAGS-CONTRACT.md 3: Duffel item with the passengers list (flat fields = the lead) and bags. */
        public HoldRequest(String offerId, String passengerFirstName, String passengerLastName, UUID principalUserId,
                           String idempotencyKey, String orderCorrelationId, PassengerIdentityFields identity,
                           PassengerData lead, java.util.List<com.waylo.packagebookingservice.dto.SeatChoice> seats,
                           java.util.List<com.waylo.packagebookingservice.dto.DuffelPassenger> passengers,
                           java.util.List<com.waylo.packagebookingservice.dto.BagChoice> bags) {
            this(offerId, null, passengerFirstName, passengerLastName, principalUserId, idempotencyKey, orderCorrelationId,
                    identity.type(), identity.number(), identity.nationality(), lead.passengerGender(),
                    lead.passengerBirthDate(), lead.passengerEmail(), lead.passengerPhone(), lead.passportNumber(),
                    lead.passportCountry(), lead.passportExpiry(), seats == null || seats.isEmpty() ? null : seats,
                    passengers == null || passengers.isEmpty() ? null : passengers,
                    bags == null || bags.isEmpty() ? null : bags);
        }
        /** Without Duffel seats. */
        public HoldRequest(String offerId, String seatNumber, String passengerFirstName, String passengerLastName,
                           UUID principalUserId, String idempotencyKey, String orderCorrelationId,
                           String identityType, String identityNumber, String nationality, String passengerGender,
                           LocalDate passengerBirthDate, String passengerEmail, String passengerPhone, String passportNumber,
                           String passportCountry, LocalDate passportExpiry) {
            this(offerId, seatNumber, passengerFirstName, passengerLastName, principalUserId, idempotencyKey,
                    orderCorrelationId, identityType, identityNumber, nationality, passengerGender, passengerBirthDate,
                    passengerEmail, passengerPhone, passportNumber, passportCountry, passportExpiry, null);
        }

        /** SEAT-MAP-CONTRACT.md 6.3: Duffel seats [{segmentIndex, designator}], null/empty = none. */
        public HoldRequest(String offerId, String seatNumber, String passengerFirstName, String passengerLastName,
                           UUID principalUserId, String idempotencyKey, String orderCorrelationId,
                           String identityType, String identityNumber, String nationality, PassengerData p,
                           java.util.List<com.waylo.packagebookingservice.dto.SeatChoice> seats) {
            this(offerId, seatNumber, passengerFirstName, passengerLastName, principalUserId, idempotencyKey,
                    orderCorrelationId, identityType, identityNumber, nationality, p.passengerGender(),
                    p.passengerBirthDate(), p.passengerEmail(), p.passengerPhone(), p.passportNumber(),
                    p.passportCountry(), p.passportExpiry(), seats == null || seats.isEmpty() ? null : seats);
        }

        public HoldRequest(String offerId, String seatNumber, String passengerFirstName, String passengerLastName,
                           UUID principalUserId, String idempotencyKey, String orderCorrelationId,
                           String identityType, String identityNumber, String nationality, PassengerData p) {
            this(offerId, seatNumber, passengerFirstName, passengerLastName, principalUserId, idempotencyKey,
                    orderCorrelationId, identityType, identityNumber, nationality, p, null);
        }

        public HoldRequest(String offerId, String seatNumber, String passengerFirstName, String passengerLastName,
                           UUID principalUserId, String idempotencyKey, String orderCorrelationId,
                           String identityType, String identityNumber, String nationality) {
            this(offerId, seatNumber, passengerFirstName, passengerLastName, principalUserId, idempotencyKey,
                    orderCorrelationId, identityType, identityNumber, nationality, PassengerData.NONE);
        }
    }
    record Envelope<T>(boolean success, T data, String message) {}

    /** Identity fields of the lead passenger (type, number, nationality), all null when not given. */
    record PassengerIdentityFields(String type, String number, String nationality) {}
    /**
     * supplierCurrency..conditionsOfCarriageUrl: DUFFEL fields (DUFFEL-ADAPTER-CONTRACT.md 3.2), null/false for INTERNAL.
     * seats..seatsRefundAmount (SEAT-MAP-CONTRACT.md 6.3): Duffel seats [{segmentIndex, flightNumber, designator, price,
     * refused}], their TRY total, whether the airline refused them at ticketing and the refused seats' TRY amount.
     */
    record HoldDto(UUID holdId, String supplier, String flightNumber, String airline, String departureAirport,
                   String arrivalAirport, Instant departureTime, Instant arrivalTime, String cabin, String seatNumber,
                   String passengerFirstName, String passengerLastName, String currency, BigDecimal totalAmount,
                   BigDecimal supplierNetAmount, String status, Instant expiresAt, String pnr, String ticketNumber,
                   String identityType, String identityNumber, String nationality, String supplierCurrency,
                   BigDecimal supplierAmount, BigDecimal fxRate, Boolean international, JsonNode segments,
                   String conditionsOfCarriageUrl, Boolean testMode, JsonNode seats, BigDecimal seatsAmount,
                   Boolean seatsRefused, BigDecimal seatsRefundAmount, JsonNode passengers, JsonNode bags,
                   BigDecimal bagsAmount, Integer adults, BigDecimal servicesRefundAmount) {
        /**
         * D110 fields only. D112 (DUFFEL-PASSENGERS-BAGS-CONTRACT.md 3): passengers [{index, firstName, lastName,
         * ticketNumber}], bags [{id, passengerIndex, segmentIndexes, kind, maxWeightKg, quantity, price, amount,
         * refused}], bagsAmount, adults; seatsRefundAmount = servicesRefundAmount covers refused seats and bags.
         */
        public HoldDto(UUID holdId, String supplier, String flightNumber, String airline, String departureAirport,
                       String arrivalAirport, Instant departureTime, Instant arrivalTime, String cabin, String seatNumber,
                       String passengerFirstName, String passengerLastName, String currency, BigDecimal totalAmount,
                       BigDecimal supplierNetAmount, String status, Instant expiresAt, String pnr, String ticketNumber,
                       String identityType, String identityNumber, String nationality, String supplierCurrency,
                       BigDecimal supplierAmount, BigDecimal fxRate, Boolean international, JsonNode segments,
                       String conditionsOfCarriageUrl, Boolean testMode, JsonNode seats, BigDecimal seatsAmount,
                       Boolean seatsRefused, BigDecimal seatsRefundAmount) {
            this(holdId, supplier, flightNumber, airline, departureAirport, arrivalAirport, departureTime, arrivalTime, cabin,
                    seatNumber, passengerFirstName, passengerLastName, currency, totalAmount, supplierNetAmount, status,
                    expiresAt, pnr, ticketNumber, identityType, identityNumber, nationality, supplierCurrency, supplierAmount,
                    fxRate, international, segments, conditionsOfCarriageUrl, testMode, seats, seatsAmount, seatsRefused,
                    seatsRefundAmount, null, null, null, null, null);
        }

        /** Number of adults on the hold (1 when the seat service does not say). */
        public int adultCount() { return adults == null || adults < 1 ? 1 : adults; }

        /**
         * Passengers who take a seat (FLIGHT-CHILDREN-CONTRACT.md 2: the service fee counts them): the hold's passengers
         * without INFANT; adultCount when the hold has no passengers list.
         */
        public int seatedCount() {
            if (passengers == null || !passengers.isArray() || passengers.isEmpty()) return adultCount();
            int n = 0;
            for (JsonNode p : passengers) if (!"INFANT".equals(p.path("type").asString("ADULT"))) n++;
            return Math.max(1, n);
        }

        public HoldDto(UUID holdId, String supplier, String flightNumber, String airline, String departureAirport,
                       String arrivalAirport, Instant departureTime, Instant arrivalTime, String cabin, String seatNumber,
                       String passengerFirstName, String passengerLastName, String currency, BigDecimal totalAmount,
                       BigDecimal supplierNetAmount, String status, Instant expiresAt, String pnr, String ticketNumber,
                       String identityType, String identityNumber, String nationality, String supplierCurrency,
                       BigDecimal supplierAmount, BigDecimal fxRate, Boolean international, JsonNode segments,
                       String conditionsOfCarriageUrl, Boolean testMode) {
            this(holdId, supplier, flightNumber, airline, departureAirport, arrivalAirport, departureTime, arrivalTime, cabin,
                    seatNumber, passengerFirstName, passengerLastName, currency, totalAmount, supplierNetAmount, status,
                    expiresAt, pnr, ticketNumber, identityType, identityNumber, nationality, supplierCurrency, supplierAmount,
                    fxRate, international, segments, conditionsOfCarriageUrl, testMode, null, null, null, null);
        }

        public HoldDto(UUID holdId, String supplier, String flightNumber, String airline, String departureAirport,
                       String arrivalAirport, Instant departureTime, Instant arrivalTime, String cabin, String seatNumber,
                       String passengerFirstName, String passengerLastName, String currency, BigDecimal totalAmount,
                       BigDecimal supplierNetAmount, String status, Instant expiresAt, String pnr, String ticketNumber,
                       String identityType, String identityNumber, String nationality) {
            this(holdId, supplier, flightNumber, airline, departureAirport, arrivalAirport, departureTime, arrivalTime, cabin,
                    seatNumber, passengerFirstName, passengerLastName, currency, totalAmount, supplierNetAmount, status,
                    expiresAt, pnr, ticketNumber, identityType, identityNumber, nationality, null, null, null, null, null, null, null);
        }

        public boolean isInternational() { return Boolean.TRUE.equals(international); }
    }

    /** customerRefundAmount = refundTry, supplierRecoverableAmount = supplier refund in supplierCurrency. */
    record RefundQuoteDto(UUID holdId, String currency, BigDecimal customerRefundAmount, BigDecimal supplierRecoverableAmount,
                          String rule, String quoteId, String refundTo, Instant expiresAt, String supplierCurrency) {}
}
