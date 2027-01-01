package com.waylo.carrentalservice.rules;

import com.waylo.carrentalservice.config.CarSettings;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;

/**
 * D125 CAR-SEASON-PRICES-CONTRACT 1: day i (0-based) of a rental starts at pickup + i x 24 h and its calendar day in
 * Europe/Istanbul picks the season that contains it, else the default daily price. Without a season the result is
 * exactly {@link RentalRules#total}.
 */
public final class SeasonPricing {

    private SeasonPricing() { }

    public record Season(String name, LocalDate validFrom, LocalDate validTo, BigDecimal dailyRate) { }

    /** One run of equal days; season null = the default price of the rate. */
    public record PriceLine(int days, BigDecimal dailyRate, String season) { }

    /** Lines, total (days + one-way fee) and the display daily rate (average when there is more than one line). */
    public record Price(List<PriceLine> lines, BigDecimal total, BigDecimal dailyRate) { }

    /** The first and last calendar day a rental of {@code days} from {@code pickupAt} can touch. */
    public static LocalDate firstDay(Instant pickupAt) {
        return LocalDate.ofInstant(pickupAt, CarSettings.ZONE);
    }

    public static LocalDate lastDay(Instant pickupAt, int days) {
        return LocalDate.ofInstant(pickupAt.plus(Duration.ofHours(24L * (days - 1))), CarSettings.ZONE);
    }

    public static Price price(Instant pickupAt, int days, BigDecimal defaultRate, List<Season> seasons, BigDecimal oneWayFee) {
        List<PriceLine> lines = new ArrayList<>();
        for (int i = 0; i < days; i++) {
            LocalDate day = LocalDate.ofInstant(pickupAt.plus(Duration.ofHours(24L * i)), CarSettings.ZONE);
            Season s = seasons.stream().filter(x -> !day.isBefore(x.validFrom()) && !day.isAfter(x.validTo()))
                    .findFirst().orElse(null);
            BigDecimal rate = s == null ? defaultRate : s.dailyRate();
            String name = s == null ? null : s.name();
            int last = lines.size() - 1;
            if (last >= 0 && lines.get(last).dailyRate().compareTo(rate) == 0
                    && Objects.equals(lines.get(last).season(), name)) {
                lines.set(last, new PriceLine(lines.get(last).days() + 1, lines.get(last).dailyRate(), name));
            } else {
                lines.add(new PriceLine(1, rate, name));
            }
        }
        if (lines.size() == 1) {
            PriceLine only = lines.get(0);
            return new Price(lines, RentalRules.total(days, only.dailyRate(), oneWayFee), only.dailyRate());
        }
        BigDecimal dayTotal = BigDecimal.ZERO;
        for (PriceLine l : lines) dayTotal = dayTotal.add(l.dailyRate().multiply(BigDecimal.valueOf(l.days())));
        BigDecimal total = dayTotal.add(oneWayFee).setScale(2, RoundingMode.HALF_EVEN);
        BigDecimal average = dayTotal.divide(BigDecimal.valueOf(days), 2, RoundingMode.HALF_UP);
        return new Price(List.copyOf(lines), total, average);
    }
}
