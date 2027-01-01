package com.waylo.packagebookingservice.tour;

import com.waylo.packagebookingservice.event.OutboxWriter;
import com.waylo.packagebookingservice.event.PartnerDecisionEvent;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Clock;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.UUID;

/**
 * DECISIONS-3112 8.4: reminds the agency of the decision day of a departure's minimum number of participants, once
 * {@link TourRules#MIN_REMINDER_DAYS_BEFORE} days before and once on the day (mail to the owners through partner-events,
 * subjectType TOUR_DEPARTURE, decision MIN_REMINDER or MIN_DAY). Only OPEN departures below the minimum. Nothing is
 * cancelled here: after the day the departure is just not sold until the agency runs it ("Yine de yap") or cancels it.
 * Hourly (Istanbul). Each reminder is marked with a conditional UPDATE in the same transaction as its outbox row, so two
 * instances or a retry never send it twice.
 */
@Component
public class TourMinDecisionJob {

    private static final Logger log = LoggerFactory.getLogger(TourMinDecisionJob.class);
    static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("dd.MM.yyyy");

    private final TourDepartureRepository departures;
    private final TourRepository tours;
    private final TourHoldRepository holds;
    private final OutboxWriter outbox;
    private final TransactionTemplate tx;
    private final Clock clock;

    public TourMinDecisionJob(TourDepartureRepository departures, TourRepository tours, TourHoldRepository holds,
                              OutboxWriter outbox, org.springframework.transaction.PlatformTransactionManager txManager,
                              Clock clock) {
        this.departures = departures;
        this.tours = tours;
        this.holds = holds;
        this.outbox = outbox;
        this.tx = new TransactionTemplate(txManager);
        this.clock = clock;
    }

    @Scheduled(cron = "${waylo.tour.min-decision-cron:0 15 * * * *}", zone = "Europe/Istanbul")
    public void scheduled() {
        try {
            int n = run();
            if (n > 0) log.info("Tour minimum decision job sent {} reminder(s)", n);
        } catch (RuntimeException e) {
            log.warn("Tour minimum decision job failed, will retry next hour: {}", e.getMessage());
        }
    }

    /** Returns how many reminders were written to the outbox in this run. */
    public int run() {
        LocalDate today = clock.instant().atZone(TourService.ISTANBUL).toLocalDate();
        int n = 0;
        for (TourDeparture d : departures.findOpenWithMinimum(today,
                today.plusDays(TourRules.MIN_DECISION_DAYS + TourRules.MIN_REMINDER_DAYS_BEFORE))) {
            try {
                Integer sent = tx.execute(st -> remind(d.id, today));
                n += sent == null ? 0 : sent;
            } catch (RuntimeException e) {
                log.warn("Tour minimum reminder for departure {} failed, will retry: {}", d.id, e.getMessage());
            }
        }
        return n;
    }

    /** The reminder due today for one departure, 0 or 1. Runs in its own transaction. */
    int remind(UUID departureId, LocalDate today) {
        TourDeparture d = departures.findById(departureId).orElse(null);
        if (d == null || d.state != TourDeparture.State.OPEN || d.minPeople == null) return 0;
        LocalDate day = TourRules.decisionDate(d.startDate, d.minPeople);
        int sold = (int) holds.soldPlaces(d.id);
        if (sold >= d.minPeople) return 0; // reached, the next confirmation or the agency makes it GUARANTEED
        String decision;
        if (!today.isBefore(day)) {
            if (d.minReminderDayAt != null || departures.markReminderDay(d.id) != 1) return 0;
            decision = "MIN_DAY";
        } else if (!today.isBefore(day.minusDays(TourRules.MIN_REMINDER_DAYS_BEFORE))) {
            if (d.minReminderBeforeAt != null || departures.markReminderBefore(d.id) != 1) return 0;
            decision = "MIN_REMINDER";
        } else {
            return 0;
        }
        Tour t = tours.findById(d.tourId).orElse(null);
        if (t == null) return 0;
        String name = t.title + ", " + DAY.format(d.startDate);
        String reason = "Onaylı katılımcı " + sold + ", en az " + d.minPeople + ". Karar günü " + DAY.format(day) + ".";
        new PartnerDecisionEvent(t.organizationId, "TOUR_DEPARTURE", name, decision, reason, "/partner/tour/" + t.id, false)
                .writeTo(outbox);
        return 1;
    }
}
