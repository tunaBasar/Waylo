package com.waylo.pricingservice.service;

import com.waylo.pricingservice.dto.PreviewRequest;
import com.waylo.pricingservice.repository.CampaignRepository;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** Campaign times are Istanbul local time: the preview must look campaigns up with Istanbul "now", not UTC. */
class PreviewServiceClockTest {

    private final CampaignRepository campaigns = mock(CampaignRepository.class);
    private final TaxService taxService = mock(TaxService.class);

    private LocalDateTime lookupTimeAt(String utcInstant) {
        when(taxService.linesFor(any(), any(), any(), any())).thenReturn(List.of());
        PreviewService service = new PreviewService(mock(QuoteLogic.class), campaigns, taxService,
                Clock.fixed(Instant.parse(utcInstant), ZoneOffset.UTC));
        service.preview(new PreviewRequest("FLIGHT", UUID.randomUUID(), new BigDecimal("1000.00"), "TRY", "YAZ10"), "YAZ10");
        ArgumentCaptor<LocalDateTime> now = ArgumentCaptor.forClass(LocalDateTime.class);
        verify(campaigns).findActiveForVerticalAndOrg(eq("FLIGHT"), any(), now.capture());
        return now.getValue();
    }

    @Test
    void utcEveningIsAlreadyNextDayInIstanbul() {
        // 22:30 UTC on 8 December is 01:30 on 9 December in Istanbul (UTC+3), across the day boundary
        assertThat(lookupTimeAt("2026-12-08T22:30:00Z")).isEqualTo(LocalDateTime.of(2026, 12, 9, 1, 30));
    }

    @Test
    void justBeforeIstanbulMidnightStaysOnTheSameDay() {
        // 20:59:59 UTC is 23:59:59 in Istanbul, one second later the day changes
        assertThat(lookupTimeAt("2026-12-08T20:59:59Z")).isEqualTo(LocalDateTime.of(2026, 12, 8, 23, 59, 59));
    }

    @Test
    void campaignStartingIn_theFirstThreeHours_isFound() {
        // a campaign that started at 10:00 Istanbul is active at 07:30 UTC (10:30 Istanbul), a UTC "now" of 07:30 would miss it
        assertThat(lookupTimeAt("2026-12-08T07:30:00Z")).isAfter(LocalDateTime.of(2026, 12, 8, 10, 0));
    }
}
