package com.waylo.carrentalservice.service;

import com.waylo.carrentalservice.domain.CategoryRate;
import com.waylo.carrentalservice.repository.CategoryRateRepository;
import com.waylo.carrentalservice.rules.SeasonPricing;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

/** D125: the one place offer and hold price a rental with the rate and its seasons. */
final class RatePrices {

    private RatePrices() { }

    static SeasonPricing.Price of(CategoryRateRepository rates, CategoryRate rate, Instant pickupAt, int days,
                                  BigDecimal oneWayFee) {
        List<SeasonPricing.Season> seasons = rate.id == null ? List.of()
                : rates.seasonsTouching(rate.id, SeasonPricing.firstDay(pickupAt), SeasonPricing.lastDay(pickupAt, days))
                        .stream().map(s -> new SeasonPricing.Season(s.name, s.validFrom, s.validTo, s.dailyRate)).toList();
        return SeasonPricing.price(pickupAt, days, rate.dailyRate, seasons == null ? List.of() : seasons, oneWayFee);
    }
}
