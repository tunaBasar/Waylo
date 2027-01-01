package com.waylo.hotelservice.ownsale;

import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

/** D133: guest name, phone and note of an own sale are cleared 30 days after check-out, nothing else. */
class OwnSaleGuestDataPurgeJobTest {

    @Test
    void clearsStaysThatEndedMoreThan30DaysAgo() {
        OwnSaleRepository repo = mock(OwnSaleRepository.class);
        Clock clock = Clock.fixed(Instant.parse("2027-03-01T01:00:00Z"), ZoneOffset.UTC);
        when(repo.clearGuestData(eq(LocalDate.of(2027, 1, 30)), any())).thenReturn(4);

        assertThat(new OwnSaleGuestDataPurgeJob(repo, clock).run()).isEqualTo(4);
        verify(repo).clearGuestData(LocalDate.of(2027, 1, 30), Instant.parse("2027-03-01T01:00:00Z"));
        assertThat(OwnSaleGuestDataPurgeJob.KEEP_DAYS_AFTER_CHECKOUT).isEqualTo(30);
    }
}
