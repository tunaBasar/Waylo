package com.waylo.packagebookingservice.tour;

import com.waylo.packagebookingservice.event.OutboxWriter;
import com.waylo.packagebookingservice.event.PartnerDecisionEvent;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.transaction.PlatformTransactionManager;

import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneOffset;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** DECISIONS-3112 8.4a: reminders 3 days before and on the decision day, once each, only below the minimum. */
class TourMinDecisionJobTest {

    TourDepartureRepository departures = mock(TourDepartureRepository.class);
    TourRepository tours = mock(TourRepository.class);
    TourHoldRepository holds = mock(TourHoldRepository.class);
    OutboxWriter outbox = mock(OutboxWriter.class);
    TourMinDecisionJob job = new TourMinDecisionJob(departures, tours, holds, outbox, mock(PlatformTransactionManager.class),
            Clock.fixed(java.time.Instant.parse("2027-06-01T09:00:00Z"), ZoneOffset.UTC));
    TourDeparture d = new TourDeparture();
    Tour t = new Tour();

    @BeforeEach
    void setUp() {
        t.id = UUID.randomUUID();
        t.organizationId = UUID.randomUUID();
        t.title = "Kapadokya turu";
        d.id = UUID.randomUUID();
        d.tourId = t.id;
        d.state = TourDeparture.State.OPEN;
        d.startDate = LocalDate.of(2027, 6, 30); // decision day 10.06.2027
        d.startTime = LocalTime.of(8, 0);
        d.minPeople = 10;
        when(departures.findById(d.id)).thenReturn(Optional.of(d));
        when(tours.findById(t.id)).thenReturn(Optional.of(t));
        when(holds.soldPlaces(d.id)).thenReturn(4L);
        when(departures.markReminderBefore(d.id)).thenReturn(1);
        when(departures.markReminderDay(d.id)).thenReturn(1);
    }

    private PartnerDecisionEvent sent() {
        ArgumentCaptor<Object> ev = ArgumentCaptor.forClass(Object.class);
        verify(outbox).write(eq("ORGANIZATION"), eq(t.organizationId.toString()), eq(PartnerDecisionEvent.TOPIC), anyString(), ev.capture());
        return (PartnerDecisionEvent) ev.getValue();
    }

    @Test
    void tooEarly_nothing() {
        assertThat(job.remind(d.id, LocalDate.of(2027, 6, 6))).isZero();
        verify(outbox, never()).write(any(), any(), any(), any(), any());
    }

    @Test
    void threeDaysBefore_reminderWithNumbers() {
        assertThat(job.remind(d.id, LocalDate.of(2027, 6, 7))).isEqualTo(1);
        PartnerDecisionEvent e = sent();
        assertThat(e.getSubjectType()).isEqualTo("TOUR_DEPARTURE");
        assertThat(e.getDecision()).isEqualTo("MIN_REMINDER");
        assertThat(e.getSubjectName()).isEqualTo("Kapadokya turu, 30.06.2027");
        assertThat(e.getReason()).isEqualTo("Onaylı katılımcı 4, en az 10. Karar günü 10.06.2027.");
        assertThat(e.getLink()).isEqualTo("/partner/tour/" + t.id);
    }

    @Test
    void onTheDay_dayReminder() {
        assertThat(job.remind(d.id, LocalDate.of(2027, 6, 10))).isEqualTo(1);
        assertThat(sent().getDecision()).isEqualTo("MIN_DAY");
        verify(departures, never()).markReminderBefore(any());
    }

    @Test
    void alreadySent_orAnotherInstanceWasFirst_nothing() {
        when(departures.markReminderDay(d.id)).thenReturn(0);
        assertThat(job.remind(d.id, LocalDate.of(2027, 6, 10))).isZero();
        d.minReminderBeforeAt = java.time.Instant.now();
        assertThat(job.remind(d.id, LocalDate.of(2027, 6, 8))).isZero();
        verify(departures, never()).markReminderBefore(any());
        verify(outbox, never()).write(any(), any(), any(), any(), any());
    }

    @Test
    void minimumReached_decided_orCancelled_nothing() {
        when(holds.soldPlaces(d.id)).thenReturn(10L);
        assertThat(job.remind(d.id, LocalDate.of(2027, 6, 10))).isZero();
        when(holds.soldPlaces(d.id)).thenReturn(4L);
        d.state = TourDeparture.State.GUARANTEED;
        assertThat(job.remind(d.id, LocalDate.of(2027, 6, 10))).isZero();
        d.state = TourDeparture.State.CANCELLED;
        assertThat(job.remind(d.id, LocalDate.of(2027, 6, 10))).isZero();
        verify(outbox, never()).write(any(), any(), any(), any(), any());
    }
}
