package com.waylo.crmservice.dto;

import com.waylo.crmservice.domain.PriceAlert;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

public final class PriceAlertDtos {
    private PriceAlertDtos() {}

    /** travelDate is parsed by the service so a bad date is 400 PRICE_ALERT_INVALID like the other rules. */
    public record PriceAlertRequest(String vertical, String origin, String destination, String travelDate, Integer adults,
                                    /** D130 HOTEL: origin = city; hotelId/hotelName for one hotel; travelDate = check-in */
                                    UUID hotelId, String hotelName, String checkOut, Integer rooms, List<Integer> childrenAges,
                                    BigDecimal wishedPrice) {
        public PriceAlertRequest(String vertical, String origin, String destination, String travelDate, Integer adults) {
            this(vertical, origin, destination, travelDate, adults, null, null, null, null, null, null);
        }
    }

    public record PriceAlertResponse(UUID id, String vertical, String origin, String destination, LocalDate travelDate,
                                     int adults, String currency, BigDecimal baselinePrice, BigDecimal lastPrice,
                                     BigDecimal lastNotifiedPrice, String status, Instant lastCheckedAt, Instant createdAt,
                                     UUID hotelId, LocalDate checkOut, Integer rooms, List<Integer> childrenAges, BigDecimal wishedPrice) {
        public static PriceAlertResponse of(PriceAlert a) {
            return new PriceAlertResponse(a.getId(), a.getVertical().name(), a.getOrigin(), a.getDestination(),
                    a.getTravelDate(), a.getAdults(), a.getCurrency(), a.getBaselinePrice(), a.getLastPrice(),
                    a.getLastNotifiedPrice(), a.getStatus().name(), a.getLastCheckedAt(), a.getCreatedAt(),
                    a.getHotelId(), a.getCheckOut(), a.getRooms(), ages(a.getChildrenAges()), a.getWishedPrice());
        }

        static List<Integer> ages(String s) {
            if (s == null || s.isBlank()) return List.of();
            return java.util.Arrays.stream(s.split(",")).map(String::trim).filter(x -> !x.isEmpty()).map(Integer::valueOf).toList();
        }
    }

    /** created = false when the same alert already existed (POST answers 200 instead of 201). */
    public record CreateResult(PriceAlertResponse alert, boolean created) {}
}
