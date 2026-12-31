package com.waylo.hotelservice.bulkprice;

import com.waylo.hotelservice.bulkprice.BulkPriceMath.Action;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

public final class BulkPriceDtos {

    private BulkPriceDtos() {}

    /** Empty roomTypeIds / ratePlanIds = all of the chosen hotels. weekdays: ISO 1 (Monday) .. 7 (Sunday). */
    public record BulkPriceRequest(
            @NotEmpty @Size(max = 50) List<UUID> hotelIds,
            @Size(max = 200) List<UUID> roomTypeIds,
            @Size(max = 200) List<UUID> ratePlanIds,
            @NotNull LocalDate from,
            @NotNull LocalDate to,
            @NotEmpty @Size(max = 7) List<Integer> weekdays,
            @NotNull Action action,
            @NotNull BigDecimal value,
            Integer rounding) {}

    public record Warning(String code, String message) {}

    public record BulkPricePreview(
            int nights, int rows, int unchanged,
            BigDecimal oldMin, BigDecimal oldMax, BigDecimal newMin, BigDecimal newMax,
            List<String> currencies, List<Warning> warnings, boolean applicable) {}

    public record BulkPriceOperationResponse(
            UUID id, UUID actorUserId, String action, BigDecimal value, int rounding,
            LocalDate from, LocalDate to, List<Integer> weekdays, List<UUID> hotelIds,
            int changedRows, Instant createdAt, Instant undoneAt) {}

    public record ChangedNight(UUID hotelId, UUID roomTypeId, UUID ratePlanId, LocalDate stayDate) {}
}
