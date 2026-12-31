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
            case "TUR", "TOUR" -> "TOUR";
            default -> null;
        };
    }

    /** D93: the note shown instead of KDV lines on an international flight. */
    public static final String INTERNATIONAL_NOTE = "Uluslararası taşımacılık KDV'den istisnadır (KDV Kanunu md. 14).";

    /** True for an international flight: no FLIGHT KDV applies (D93). */
    public static boolean exemptInternational(String vertical, boolean international) {
        return international && "FLIGHT".equals(taxVertical(vertical));
    }

    /** Tax note for the sale, null when the normal lines apply. */
    public static String taxNote(String vertical, boolean international) {
        return exemptInternational(vertical, international) ? INTERNATIONAL_NOTE : null;
    }

    /** Lines of a sale; an international flight has none (D93). */
    public List<TaxLine> linesFor(String vertical, UUID orgId, LocalDate serviceDate, BigDecimal paidAmount,
                                  boolean international) {
        if (exemptInternational(vertical, international)) return List.of();
        return linesFor(vertical, orgId, serviceDate, paidAmount);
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
