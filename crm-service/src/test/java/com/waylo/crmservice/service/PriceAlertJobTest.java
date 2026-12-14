package com.waylo.crmservice.service;

import com.waylo.crmservice.domain.PriceAlert;
import com.waylo.crmservice.event.OutboxWriter;
import com.waylo.crmservice.event.PriceAlertEvent;
import com.waylo.crmservice.repository.PriceAlertRepository;
import org.junit.jupiter.api.Test;
import org.springframework.data.domain.Pageable;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import java.util.function.Consumer;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

class PriceAlertJobTest {

    private final PriceAlertRepository repo = mock(PriceAlertRepository.class);
    private final FareLookup fares = mock(FareLookup.class);
    private final OutboxWriter outbox = mock(OutboxWriter.class);
    private final TransactionTemplate tx = mock(TransactionTemplate.class);
    private final PriceAlertJob job = new PriceAlertJob(repo, fares, outbox, tx);
    private final UUID customer = UUID.randomUUID();
    private final LocalDate today = LocalDate.of(2026, 12, 1);
    // run() checks against the real clock, so the travel date must stay in the future (a fixed date expired on 13.12.2026)
    private final LocalDate date = LocalDate.now(PriceAlertService.ISTANBUL).plusDays(60);
    private final Instant now = Instant.parse("2026-12-01T09:00:00Z");
    private final Instant earlier = Instant.parse("2026-11-30T09:00:00Z");

    private PriceAlert alert(String baseline) {
        PriceAlert a = new PriceAlert(customer, PriceAlert.Vertical.FLIGHT, "IST", "AYT", "ist", "ayt", date, 2, earlier);
        if (baseline != null) {
            a.setBaselinePrice(new BigDecimal(baseline));
            a.setLastPrice(new BigDecimal(baseline));
            a.setCurrency("TRY");
        }
        a.setLastCheckedAt(earlier);
        return a;
    }

    private void price(String p) {
        when(fares.current(any(), any(), any(), any(), anyInt()))
                .thenReturn(FareLookup.Quote.ok(p == null ? null : new BigDecimal(p), "TRY"));
    }

    private void kind(FareLookup.Kind k) {
        when(fares.current(any(), any(), any(), any(), anyInt())).thenReturn(new FareLookup.Quote(k, null, null));
    }

    @Test
    void threshold_isFivePercentOrAtLeast25() {
        assertThat(PriceAlertJob.threshold(new BigDecimal("1650.00"))).isEqualByComparingTo("1567.50");
        assertThat(PriceAlertJob.threshold(new BigDecimal("300.00"))).isEqualByComparingTo("275.00");
    }

    @Test
    void travelDateBeforeToday_expiresWithoutLookup() {
        PriceAlert a = new PriceAlert(customer, PriceAlert.Vertical.BUS, "Ankara", "İzmir", "ankara", "izmir",
                today.minusDays(1), 1, earlier);
        var r = job.check(a, today, now);
        assertThat(r.outcome()).isEqualTo(PriceAlertJob.Outcome.EXPIRED);
        assertThat(a.getStatus()).isEqualTo(PriceAlert.Status.EXPIRED);
        verifyNoInteractions(fares);
    }

    @Test
    void travelDateToday_isStillChecked() {
        PriceAlert a = new PriceAlert(customer, PriceAlert.Vertical.FLIGHT, "IST", "AYT", "ist", "ayt", today, 1, earlier);
        price("1000");
        assertThat(job.check(a, today, now).outcome()).isEqualTo(PriceAlertJob.Outcome.BASELINE);
    }

    @Test
    void noBaseline_setsBaselineAndLastPrice_noEvent() {
        PriceAlert a = alert(null);
        price("1650");
        var r = job.check(a, today, now);
        assertThat(r.outcome()).isEqualTo(PriceAlertJob.Outcome.BASELINE);
        assertThat(r.event()).isNull();
        assertThat(a.getBaselinePrice()).isEqualByComparingTo("1650.00");
        assertThat(a.getLastPrice()).isEqualByComparingTo("1650.00");
        assertThat(a.getCurrency()).isEqualTo("TRY");
        assertThat(a.getLastNotifiedPrice()).isNull();
        assertThat(a.getLastCheckedAt()).isEqualTo(now);
    }

    @Test
    void dropExactlyAtThreshold_notifies() {
        PriceAlert a = alert("1650.00");
        price("1567.50");
        var r = job.check(a, today, now);
        assertThat(r.outcome()).isEqualTo(PriceAlertJob.Outcome.DROPPED);
        assertThat(a.getLastNotifiedPrice()).isEqualByComparingTo("1567.50");
        assertThat(a.getLastPrice()).isEqualByComparingTo("1567.50");
    }

    @Test
    void dropJustAboveThreshold_onlyUpdatesLastPrice() {
        PriceAlert a = alert("1650.00");
        price("1567.51");
        var r = job.check(a, today, now);
        assertThat(r.outcome()).isEqualTo(PriceAlertJob.Outcome.CHECKED);
        assertThat(r.event()).isNull();
        assertThat(a.getLastNotifiedPrice()).isNull();
        assertThat(a.getLastPrice()).isEqualByComparingTo("1567.51");
    }

    @Test
    void smallReference_uses25Minimum() {
        PriceAlert a = alert("300.00");
        price("276.00");
        assertThat(job.check(a, today, now).outcome()).isEqualTo(PriceAlertJob.Outcome.CHECKED);
        price("275.00");
        assertThat(job.check(a, today, now).outcome()).isEqualTo(PriceAlertJob.Outcome.DROPPED);
    }

    @Test
    void secondDrop_isMeasuredFromLastNotifiedPrice() {
        PriceAlert a = alert("1650.00");
        a.setLastNotifiedPrice(new BigDecimal("1480.00"));
        // 1500 is far below the baseline but above 1480 - 74.00 = 1406.00
        price("1500.00");
        assertThat(job.check(a, today, now).outcome()).isEqualTo(PriceAlertJob.Outcome.CHECKED);
        assertThat(a.getLastNotifiedPrice()).isEqualByComparingTo("1480.00");

        price("1406.00");
        var r = job.check(a, today, now);
        assertThat(r.outcome()).isEqualTo(PriceAlertJob.Outcome.DROPPED);
        assertThat(r.event().getOldPrice()).isEqualByComparingTo("1480.00");
        assertThat(a.getLastNotifiedPrice()).isEqualByComparingTo("1406.00");
    }

    @Test
    void priceRise_doesNotNotify() {
        PriceAlert a = alert("1650.00");
        price("1900.00");
        assertThat(job.check(a, today, now).outcome()).isEqualTo(PriceAlertJob.Outcome.CHECKED);
        assertThat(a.getLastPrice()).isEqualByComparingTo("1900.00");
    }

    @Test
    void upstream5xxOrTimeout_skipsAndLeavesAlertUntouched() {
        PriceAlert a = alert("1650.00");
        kind(FareLookup.Kind.UNAVAILABLE);
        var r = job.check(a, today, now);
        assertThat(r.outcome()).isEqualTo(PriceAlertJob.Outcome.SKIPPED);
        assertThat(a.getLastCheckedAt()).isEqualTo(earlier);
        assertThat(a.getLastPrice()).isEqualByComparingTo("1650.00");
    }

    @Test
    void upstream4xx_onlyUpdatesLastCheckedAt() {
        PriceAlert a = alert("1650.00");
        kind(FareLookup.Kind.CLIENT_ERROR);
        var r = job.check(a, today, now);
        assertThat(r.outcome()).isEqualTo(PriceAlertJob.Outcome.CLIENT_ERROR);
        assertThat(a.getLastCheckedAt()).isEqualTo(now);
        assertThat(a.getLastPrice()).isEqualByComparingTo("1650.00");
        assertThat(a.getBaselinePrice()).isEqualByComparingTo("1650.00");
    }

    @Test
    void nothingOnSale_lastPriceNull_noEvent() {
        PriceAlert a = alert("1650.00");
        price(null);
        var r = job.check(a, today, now);
        assertThat(r.outcome()).isEqualTo(PriceAlertJob.Outcome.CHECKED);
        assertThat(r.event()).isNull();
        assertThat(a.getLastPrice()).isNull();
        assertThat(a.getBaselinePrice()).isEqualByComparingTo("1650.00");
    }

    @Test
    void dropEvent_payload() {
        PriceAlert a = alert("1650.00");
        price("1480.00");
        PriceAlertEvent e = job.check(a, today, now).event();
        assertThat(e.getEventId()).isNotBlank();
        assertThat(e.getEventType()).isEqualTo("PRICE_DROPPED");
        assertThat(e.getCustomerId()).isEqualTo(customer);
        assertThat(e.getAlertId()).isEqualTo(a.getId());
        assertThat(e.getVertical()).isEqualTo("FLIGHT");
        assertThat(e.getOrigin()).isEqualTo("IST");
        assertThat(e.getDestination()).isEqualTo("AYT");
        assertThat(e.getTravelDate()).isEqualTo(date);
        assertThat(e.getAdults()).isEqualTo(2);
        assertThat(e.getOldPrice()).isEqualByComparingTo("1650.00");
        assertThat(e.getNewPrice()).isEqualByComparingTo("1480.00");
        assertThat(e.getCurrency()).isEqualTo("TRY");
        assertThat(e.getOccurredAt()).isEqualTo(now);
    }

    @Test
    @SuppressWarnings("unchecked")
    void run_savesAndWritesOutboxKeyedByCustomer_skipsUnavailable() {
        runTransactionsInline();
        PriceAlert drop = alert("1650.00");
        PriceAlert down = alert("1650.00");
        when(repo.findDue(eq(PriceAlert.Status.ACTIVE), any(Pageable.class))).thenReturn(List.of(drop, down));
        when(repo.existsById(any())).thenReturn(true);
        when(fares.current(any(), any(), any(), any(), anyInt()))
                .thenReturn(FareLookup.Quote.ok(new BigDecimal("1400"), "TRY"))
                .thenReturn(new FareLookup.Quote(FareLookup.Kind.UNAVAILABLE, null, null));

        job.run();

        verify(repo).findDue(eq(PriceAlert.Status.ACTIVE), argThat((Pageable p) -> p.getPageSize() == 200 && p.getPageNumber() == 0));
        verify(repo).save(drop);
        verify(repo, never()).save(down);
        verify(outbox).write(eq("PRICE_ALERT"), eq(drop.getId().toString()), eq("price-alert-events"),
                eq(customer.toString()), any(PriceAlertEvent.class));
    }

    @Test
    void run_deletedMeanwhile_isNotReinserted() {
        runTransactionsInline();
        PriceAlert a = alert("1650.00");
        when(repo.findDue(any(), any())).thenReturn(List.of(a));
        when(repo.existsById(a.getId())).thenReturn(false);
        price("1000");
        job.run();
        verify(repo, never()).save(any());
        verifyNoInteractions(outbox);
    }

    @SuppressWarnings("unchecked")
    private void runTransactionsInline() {
        doAnswer(inv -> {
            ((Consumer<TransactionStatus>) inv.getArgument(0)).accept(mock(TransactionStatus.class));
            return null;
        }).when(tx).executeWithoutResult(any());
    }
}
