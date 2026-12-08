package com.waylo.pricingservice.service;

import com.waylo.pricingservice.domain.TaxRate;
import com.waylo.pricingservice.dto.TaxLine;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;

/**
 * Pure tax rules (TAX-ADMIN-CONTRACT.md sections 1.3 and 1.4). No database access.
 */
public final class TaxCalculator {

    public static final String KDV = "KDV";
    public static final String KONAKLAMA_VERGISI = "KONAKLAMA_VERGISI";
    public static final List<String> TYPES = List.of(KDV, KONAKLAMA_VERGISI);

    private TaxCalculator() {
    }

    /**
     * Rate to use for one tax type on the service date: the row with the greatest start date on or before the
     * service date; an organisation row beats the global row of the same type. Null when no row applies.
     */
    public static TaxRate select(List<TaxRate> rows, String taxType, LocalDate serviceDate, UUID orgId) {
        List<TaxRate> eligible = rows.stream()
                .filter(r -> taxType.equals(r.getTaxType()))
                .filter(r -> !r.getValidFrom().toLocalDate().isAfter(serviceDate))
                .toList();
        Comparator<TaxRate> byStart = Comparator.comparing(TaxRate::getValidFrom);
        return eligible.stream()
                .filter(r -> orgId != null && orgId.equals(r.getScopeOrgId()))
                .max(byStart)
                .or(() -> eligible.stream().filter(r -> r.getScopeOrgId() == null).max(byStart))
                .orElse(null);
    }

    /**
     * Splits an inclusive gross amount. Base B = G / (1 + sum of rates); each tax = B x rate rounded HALF_UP to kuruş;
     * the base absorbs the rounding, so base + taxes = gross exactly. Both taxes use the same base.
     * Empty list when there is no rate.
     */
    public static List<TaxLine> split(BigDecimal gross, List<TaxRate> applicable) {
        List<TaxLine> lines = new ArrayList<>();
        if (gross == null || applicable.isEmpty()) return lines;
        BigDecimal sum = applicable.stream().map(TaxRate::getRate).reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal base = gross.divide(BigDecimal.ONE.add(sum), 10, RoundingMode.HALF_UP);
        for (TaxRate r : applicable) {
            lines.add(new TaxLine(r.getTaxType(), r.getRate(), base.multiply(r.getRate()).setScale(2, RoundingMode.HALF_UP)));
        }
        return lines;
    }

    public static BigDecimal total(List<TaxLine> lines) {
        return lines.isEmpty() ? null : lines.stream().map(TaxLine::amount).reduce(BigDecimal.ZERO, BigDecimal::add);
    }
}
