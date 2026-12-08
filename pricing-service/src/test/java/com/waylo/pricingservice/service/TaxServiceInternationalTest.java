package com.waylo.pricingservice.service;

import com.waylo.pricingservice.domain.TaxRate;
import com.waylo.pricingservice.dto.PreviewRequest;
import com.waylo.pricingservice.dto.PreviewResponse;
import com.waylo.pricingservice.dto.TaxLine;
import com.waylo.pricingservice.repository.CampaignRepository;
import com.waylo.pricingservice.repository.TaxRateRepository;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** D93 / DUFFEL-ADAPTER-CONTRACT.md 6: an international flight has no FLIGHT KDV line, only the exemption note. */
class TaxServiceInternationalTest {

    private final TaxRateRepository rates = mock(TaxRateRepository.class);
    private final Clock clock = Clock.fixed(Instant.parse("2026-12-08T09:00:00Z"), ZoneOffset.UTC);
    private final TaxService tax = new TaxService(rates, clock);

    private static TaxRate kdv20() {
        TaxRate r = new TaxRate();
        r.setId(UUID.randomUUID());
        r.setVertical("FLIGHT");
        r.setTaxType(TaxCalculator.KDV);
        r.setRate(new BigDecimal("20.00"));
        r.setInclusive(true);
        r.setValidFrom(LocalDateTime.of(2020, 1, 1, 0, 0));
        return r;
    }

    @Test
    void internationalFlightHasNoKdvLines() {
        assertThat(tax.linesFor("FLIGHT", null, LocalDate.of(2026, 12, 22), new BigDecimal("5227.20"), true)).isEmpty();
        verifyNoInteractions(rates);
        assertThat(TaxService.taxNote("FLIGHT", true))
                .isEqualTo("Uluslararası taşımacılık KDV'den istisnadır (KDV Kanunu md. 14).");
    }

    @Test
    void domesticFlightKeepsKdv() {
        when(rates.findByVertical("FLIGHT")).thenReturn(List.of(kdv20()));
        List<TaxLine> lines = tax.linesFor("FLIGHT", null, LocalDate.of(2026, 12, 22), new BigDecimal("1200.00"), false);
        assertThat(lines).hasSize(1);
        assertThat(TaxService.taxNote("FLIGHT", false)).isNull();
    }

    @Test
    void internationalFlagOnlyAffectsFlights() {
        assertThat(TaxService.exemptInternational("HOTEL", true)).isFalse();
        assertThat(TaxService.exemptInternational("UÇUŞ", true)).isTrue();
        assertThat(TaxService.taxNote("BUS", true)).isNull();
    }

    @Test
    void previewCarriesNoteAndNoLinesForInternational() {
        CampaignRepository campaigns = mock(CampaignRepository.class);
        PreviewService preview = new PreviewService(mock(QuoteLogic.class), campaigns, tax, clock);
        PreviewResponse r = preview.preview(new PreviewRequest("FLIGHT", UUID.randomUUID(), new BigDecimal("5227.20"),
                "TRY", null, LocalDate.of(2026, 12, 22), true), null);
        assertThat(r.taxLines()).isEmpty();
        assertThat(r.taxNote()).isEqualTo(TaxService.INTERNATIONAL_NOTE);
        verify(rates, never()).findByVertical(any());
    }
}
