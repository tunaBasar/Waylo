package com.waylo.crmservice.dto;

import com.waylo.crmservice.domain.PriceAlert;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

public final class PriceAlertDtos {
    private PriceAlertDtos() {}

    /** travelDate is parsed by the service so a bad date is 400 PRICE_ALERT_INVALID like the other rules. */
    public record PriceAlertRequest(String vertical, String origin, String destination, String travelDate, Integer adults) {}

    public record PriceAlertResponse(UUID id, String vertical, String origin, String destination, LocalDate travelDate,
                                     int adults, String currency, BigDecimal baselinePrice, BigDecimal lastPrice,
                                     BigDecimal lastNotifiedPrice, String status, Instant lastCheckedAt, Instant createdAt) {
        public static PriceAlertResponse of(PriceAlert a) {
            return new PriceAlertResponse(a.getId(), a.getVertical().name(), a.getOrigin(), a.getDestination(),
                    a.getTravelDate(), a.getAdults(), a.getCurrency(), a.getBaselinePrice(), a.getLastPrice(),
                    a.getLastNotifiedPrice(), a.getStatus().name(), a.getLastCheckedAt(), a.getCreatedAt());
        }
    }

    /** created = false when the same alert already existed (POST answers 200 instead of 201). */
    public record CreateResult(PriceAlertResponse alert, boolean created) {}
}
