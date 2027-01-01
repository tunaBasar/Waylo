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
    void insuranceCountsOnlyWhileApprovedAndInItsPeriod_andOldToursSellUntilTheGraceDay() {
        LocalDate today = LocalDate.of(2027, 1, 10);
        AgencyDocument p = new AgencyDocument();
        p.type = AgencyDocument.Type.PACKAGE_TOUR_INSURANCE;
        p.status = AgencyDocument.Status.APPROVED;
        p.insurer = "ÖRNEK Sigorta A.Ş.";
        p.documentNumber = "ORNEK-1";
        p.validFrom = today;
        p.validUntil = today.plusDays(30);
        TourDtos.Insurance i = TourService.validInsurance(List.of(p), today);
        assertThat(i).isEqualTo(new TourDtos.Insurance("ÖRNEK Sigorta A.Ş.", "ORNEK-1", today, today.plusDays(30)));
        assertThat(TourService.validInsurance(List.of(p), today.minusDays(1))).isNull(); // not started
        assertThat(TourService.validInsurance(List.of(p), today.plusDays(31))).isNull(); // ran out
        p.status = AgencyDocument.Status.PENDING;
        assertThat(TourService.validInsurance(List.of(p), today)).isNull();
        // a TÜRSAB certificate is not a policy
        assertThat(TourService.validInsurance(List.of(tursab(AgencyDocument.Status.APPROVED, null)), today)).isNull();
        assertThat(TourRules.insuranceAllowsSale(false, TourRules.INSURANCE_GRACE_UNTIL.minusDays(1))).isTrue();
        assertThat(TourRules.insuranceAllowsSale(false, TourRules.INSURANCE_GRACE_UNTIL)).isFalse();
        assertThat(TourRules.insuranceAllowsSale(true, TourRules.INSURANCE_GRACE_UNTIL.plusDays(400))).isTrue();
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

    @Test
    void decisionDayOfTheMinimum_twentyDaysBeforeTheStart_thenNoSalesUntilDecided() {
        TourDeparture d = new TourDeparture();
        d.state = TourDeparture.State.OPEN;
        d.startDate = LocalDate.of(2027, 6, 30);
        d.startTime = LocalTime.of(8, 0);
        assertThat(TourRules.decisionDate(d.startDate, null)).isNull();
        d.minPeople = 10;
        LocalDate day = TourRules.decisionDate(d.startDate, d.minPeople);
        assertThat(day).isEqualTo(LocalDate.of(2027, 6, 10));
        Duration close = Duration.ofMinutes(30);
        Instant onTheDay = day.atTime(23, 0).atZone(TourService.ISTANBUL).toInstant();
        Instant dayAfter = day.plusDays(1).atTime(0, 30).atZone(TourService.ISTANBUL).toInstant();
        assertThat(TourRules.waitsForMinDecision(d, day)).isFalse();
        assertThat(TourService.onSale(d, onTheDay, close)).isTrue();
        assertThat(TourRules.waitsForMinDecision(d, day.plusDays(1))).isTrue();
        assertThat(TourService.onSale(d, dayAfter, close)).isFalse();
        // "Yine de yap" (or the minimum reached) makes it GUARANTEED: sold again, never cancelled by itself
        d.state = TourDeparture.State.GUARANTEED;
        assertThat(TourRules.waitsForMinDecision(d, day.plusDays(1))).isFalse();
        assertThat(TourService.onSale(d, dayAfter, close)).isTrue();
        TourDtos.Departure dto = TourService.departure(d, 3, null, 0, day.plusDays(1));
        assertThat(dto.decisionDate()).isEqualTo(day);
        assertThat(dto.decisionPending()).isFalse();
        d.state = TourDeparture.State.OPEN;
        assertThat(TourService.departure(d, 3, null, 0, day.plusDays(1)).decisionPending()).isTrue();
    }
}
