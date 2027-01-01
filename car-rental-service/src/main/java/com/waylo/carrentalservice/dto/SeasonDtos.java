package com.waylo.carrentalservice.dto;

import com.waylo.carrentalservice.domain.CarCategory;
import com.waylo.carrentalservice.domain.CategoryRateSeason;
import com.waylo.carrentalservice.domain.Transmission;
import jakarta.validation.constraints.*;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/** D125 CAR-SEASON-PRICES-CONTRACT 3: season prices of a rate and the bulk action. */
public final class SeasonDtos {

    private SeasonDtos() { }

    public record SeasonRequest(@Size(max = 60) String name, @NotNull LocalDate validFrom, @NotNull LocalDate validTo,
                                @NotNull @DecimalMin("0.01") @Digits(integer = 10, fraction = 2) BigDecimal dailyRate) { }

    public record SeasonResponse(UUID id, UUID rateId, String name, LocalDate validFrom, LocalDate validTo,
                                 BigDecimal dailyRate) {
        public static SeasonResponse of(CategoryRateSeason s) {
            return new SeasonResponse(s.id, s.rateId, s.name, s.validFrom, s.validTo, s.dailyRate);
        }
    }

    public enum BulkAction { PERCENT, PRICE }

    /**
     * Scope: rateIds, or every rate of branchId, or every rate of the company (allRates). PERCENT changes the default daily
     * price of each rate by value % (-90 to 300) and rounds to {@code rounding} (1, 5, 10, 50); PRICE takes value as is.
     */
    public record BulkSeasonRequest(List<UUID> rateIds, UUID branchId, Boolean allRates, @Size(max = 60) String name,
                                    @NotNull LocalDate validFrom, @NotNull LocalDate validTo, @NotNull BulkAction action,
                                    @NotNull @Digits(integer = 10, fraction = 2) BigDecimal value, Integer rounding,
                                    boolean preview) { }

    /** conflict: OVERLAP (with the other season) or LIMIT (60 seasons); null when the season can be stored. */
    public record BulkSeasonItem(UUID rateId, UUID branchId, CarCategory category, Transmission transmission,
                                 String currency, BigDecimal currentDailyRate, BigDecimal newDailyRate, String conflict,
                                 SeasonResponse conflictingSeason) { }

    public record BulkSeasonResponse(boolean applied, List<BulkSeasonItem> items) { }
}
