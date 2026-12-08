package com.waylo.pricingservice.service;

import com.waylo.pricingservice.domain.TaxRate;
import com.waylo.pricingservice.dto.TaxLine;
import com.waylo.pricingservice.repository.TaxRateRepository;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

/**
 * Looks up the rates for a sale and splits the inclusive price. A missing rate never blocks a sale: no rows give no lines.
 * Without a service date the sale date (Istanbul) is used.
 */
public class TaxService {

    static final ZoneId ISTANBUL = ZoneId.of("Europe/Istanbul");

    private final TaxRateRepository taxRateRepo;
    private final Clock clock;

    public TaxService(TaxRateRepository taxRateRepo, Clock clock) {
        this.taxRateRepo = taxRateRepo;
        this.clock = clock;
    }

    /** Pricing verticals arrive as OTEL, ARAÇ, UÇUŞ, OTOBÜS (campaign names) or as HOTEL, CAR, FLIGHT, BUS. */
    public static String taxVertical(String vertical) {
        if (vertical == null) return null;
        return switch (vertical.toUpperCase(Locale.ROOT)) {
            case "OTEL", "HOTEL" -> "HOTEL";
            case "ARAÇ", "ARAC", "CAR" -> "CAR";
            case "UÇUŞ", "UCUS", "FLIGHT" -> "FLIGHT";
            case "OTOBÜS", "OTOBUS", "BUS" -> "BUS";
            default -> null;
        };
    }

    public List<TaxLine> linesFor(String vertical, UUID orgId, LocalDate serviceDate, BigDecimal paidAmount) {
        String v = taxVertical(vertical);
        if (v == null || paidAmount == null || paidAmount.signum() <= 0) return List.of();
        LocalDate day = serviceDate != null ? serviceDate : LocalDate.now(clock.withZone(ISTANBUL));
        List<TaxRate> rows = taxRateRepo.findByVertical(v);
        List<TaxRate> applicable = new ArrayList<>();
        for (String type : TaxCalculator.TYPES) {
            TaxRate r = TaxCalculator.select(rows, type, day, orgId);
            if (r != null) applicable.add(r);
        }
        return TaxCalculator.split(paidAmount, applicable);
    }
}
