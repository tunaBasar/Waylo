package com.waylo.packagebookingservice.tour;

import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** Review points 9 and 10: a TÜRSAB certificate counts while APPROVED and valid; sales close 30 minutes before the start. */
class TourSaleRulesTest {

    @Test
    void salesCloseThirtyMinutesBeforeTheStart() {
        TourDeparture d = new TourDeparture();
        d.state = TourDeparture.State.OPEN;
        d.startDate = LocalDate.of(2027, 6, 10);
        d.startTime = LocalTime.of(8, 0);
        Instant start = TourService.startOf(d);
        Duration close = Duration.ofMinutes(30);
        assertThat(TourService.onSale(d, start.minus(Duration.ofMinutes(31)), close)).isTrue();
        assertThat(TourService.onSale(d, start.minus(Duration.ofMinutes(30)), close)).isFalse();
        assertThat(TourService.onSale(d, start.plusSeconds(1), close)).isFalse();
        d.state = TourDeparture.State.CLOSED;
        assertThat(TourService.onSale(d, start.minus(Duration.ofDays(1)), close)).isFalse();
    }

    private static AgencyDocument tursab(AgencyDocument.Status status, LocalDate validUntil) {
        AgencyDocument a = new AgencyDocument();
        a.type = AgencyDocument.Type.TURSAB_CERTIFICATE;
        a.status = status;
        a.validUntil = validUntil;
        a.documentNumber = "A-1234";
        return a;
    }

    @Test
    void tursabCountsOnlyWhileApprovedAndValid() {
        UUID org = UUID.randomUUID();
        LocalDate today = LocalDate.of(2027, 1, 10);
        AgencyDocumentRepository docs = mock(AgencyDocumentRepository.class);
        when(docs.findByOrganizationIdOrderByCreatedAtDesc(org)).thenReturn(List.of(tursab(AgencyDocument.Status.APPROVED, null)));
        assertThat(TourService.validTursab(docs, org, today)).isEqualTo("A-1234");
        when(docs.findByOrganizationIdOrderByCreatedAtDesc(org)).thenReturn(List.of(tursab(AgencyDocument.Status.APPROVED, today)));
        assertThat(TourService.validTursab(docs, org, today)).isEqualTo("A-1234");
        when(docs.findByOrganizationIdOrderByCreatedAtDesc(org)).thenReturn(List.of(tursab(AgencyDocument.Status.APPROVED, today.minusDays(1))));
        assertThat(TourService.validTursab(docs, org, today)).isNull();
        // approved, then taken back (REJECTED): stops at once
        when(docs.findByOrganizationIdOrderByCreatedAtDesc(org)).thenReturn(List.of(tursab(AgencyDocument.Status.REJECTED, null)));
        assertThat(TourService.validTursab(docs, org, today)).isNull();
    }
}
