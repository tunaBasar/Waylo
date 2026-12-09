package com.waylo.pricingservice.controller;

import com.waylo.pricingservice.dto.TaxLine;
import com.waylo.pricingservice.service.QuoteService;
import com.waylo.pricingservice.service.TaxService;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

/** POST /internal/pricing/tax-lines (IYZICO-CONTRACT.md 9.1): the dated lines of a sale that got none at order time. */
class TaxLinesEndpointTest {

    @Test
    void answersTheDatedLinesOfTheSale() {
        TaxService tax = mock(TaxService.class);
        UUID org = UUID.randomUUID();
        LocalDate day = LocalDate.of(2026, 12, 20);
        List<TaxLine> lines = List.of(new TaxLine("KDV", new BigDecimal("0.10"), new BigDecimal("100.00")),
                new TaxLine("KONAKLAMA_VERGISI", new BigDecimal("0.02"), new BigDecimal("20.00")));
        when(tax.linesFor("OTEL", org, day, new BigDecimal("1120.00"))).thenReturn(lines);
        QuoteController c = new QuoteController(mock(QuoteService.class), tax);
        var r = c.taxLines(new QuoteController.TaxLinesRequest("OTEL", org, day, new BigDecimal("1120.00")));
        assertThat(r.getBody()).isEqualTo(lines);
    }
}
