package com.waylo.pricingservice.service;

import com.waylo.pricingservice.domain.TaxRate;
import com.waylo.pricingservice.dto.TaxLine;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class TaxCalculatorTest {

    private static TaxRate row(String type, String rate, String from, UUID org) {
        TaxRate r = new TaxRate();
        r.setId(UUID.randomUUID());
        r.setVertical("HOTEL");
        r.setTaxType(type);
        r.setRate(new BigDecimal(rate));
        r.setInclusive(true);
        r.setValidFrom(LocalDate.parse(from).atStartOfDay());
        r.setScopeOrgId(org);
        return r;
    }

    @Test
    void selectsByServiceDate_notSaleDate() {
        List<TaxRate> rows = List.of(row("KONAKLAMA_VERGISI", "0.01", "2026-05-01", null), row("KONAKLAMA_VERGISI", "0.02", "2027-01-01", null));
        assertThat(TaxCalculator.select(rows, "KONAKLAMA_VERGISI", LocalDate.parse("2026-12-31"), null).getRate()).isEqualByComparingTo("0.01");
        // booked in December 2026 for a January 2027 stay: the 2027 rate
        assertThat(TaxCalculator.select(rows, "KONAKLAMA_VERGISI", LocalDate.parse("2027-01-01"), null).getRate()).isEqualByComparingTo("0.02");
        assertThat(TaxCalculator.select(rows, "KONAKLAMA_VERGISI", LocalDate.parse("2026-04-30"), null)).isNull();
        assertThat(TaxCalculator.select(rows, "KDV", LocalDate.parse("2027-01-01"), null)).isNull();
    }

    @Test
    void organisationRowBeatsGlobalRowOfTheSameType() {
        UUID org = UUID.randomUUID();
        List<TaxRate> rows = List.of(row("KDV", "0.10", "2026-01-01", null), row("KDV", "0.05", "2026-01-01", org));
        assertThat(TaxCalculator.select(rows, "KDV", LocalDate.parse("2026-06-01"), org).getRate()).isEqualByComparingTo("0.05");
        assertThat(TaxCalculator.select(rows, "KDV", LocalDate.parse("2026-06-01"), UUID.randomUUID()).getRate()).isEqualByComparingTo("0.10");
        assertThat(TaxCalculator.select(rows, "KDV", LocalDate.parse("2026-06-01"), null).getRate()).isEqualByComparingTo("0.10");
    }

    @Test
    void inclusiveSplit_contractExample() {
        List<TaxLine> lines = TaxCalculator.split(new BigDecimal("11100.00"),
                List.of(row("KDV", "0.10", "2026-01-01", null), row("KONAKLAMA_VERGISI", "0.01", "2026-05-01", null)));
        assertThat(lines).hasSize(2);
        assertThat(lines.get(0).amount()).isEqualByComparingTo("1000.00");
        assertThat(lines.get(1).amount()).isEqualByComparingTo("100.00");
        assertThat(TaxCalculator.total(lines)).isEqualByComparingTo("1100.00");
    }

    @Test
    void split_roundsHalfUpToKurus_andBasePlusTaxesEqualsGross() {
        BigDecimal gross = new BigDecimal("1000.00");
        List<TaxLine> lines = TaxCalculator.split(gross, List.of(row("KDV", "0.10", "2026-01-01", null)));
        // 1000 / 1.10 = 909.0909..; KDV = 90.909.. -> 90.91
        assertThat(lines.get(0).amount()).isEqualByComparingTo("90.91");
        BigDecimal base = gross.subtract(TaxCalculator.total(lines));
        assertThat(base.add(TaxCalculator.total(lines))).isEqualByComparingTo(gross);
        assertThat(base).isEqualByComparingTo("909.09");
    }

    @Test
    void noRows_noLines_nullTotal() {
        assertThat(TaxCalculator.split(new BigDecimal("500.00"), List.of())).isEmpty();
        assertThat(TaxCalculator.total(List.of())).isNull();
    }

    @Test
    void verticalNames_ofPricingCallersMapToTaxVerticals() {
        assertThat(TaxService.taxVertical("OTEL")).isEqualTo("HOTEL");
        assertThat(TaxService.taxVertical("ARAÇ")).isEqualTo("CAR");
        assertThat(TaxService.taxVertical("UÇUŞ")).isEqualTo("FLIGHT");
        assertThat(TaxService.taxVertical("OTOBÜS")).isEqualTo("BUS");
        assertThat(TaxService.taxVertical("BILINMEYEN")).isNull();
    }

    @Test
    void rowStartingAtMidnight_isInEffectThatDay() {
        TaxRate r = row("KDV", "0.10", "2026-01-01", null);
        assertThat(r.getValidFrom()).isEqualTo(LocalDateTime.of(2026, 1, 1, 0, 0));
    }
}
