package com.waylo.packagebookingservice.dto;

import java.time.LocalDate;

/**
 * DECISIONS-3112 8.2 and 8.4: the current state of a TOUR item's departure, read live (never a snapshot: OPEN becomes
 * GUARANTEED or CANCELLED after the sale). decisionDate: the day the minimum is decided, null without a minimum.
 */
public record TourDepartureFacts(Integer minPeople, int sold, String state, LocalDate decisionDate) {

    /** Yönetmelik m.14/1-d: the agency decides 20 days before the start (same rule as the tour lane's TourRules). */
    public static final int MIN_DECISION_DAYS = 20;

    public static TourDepartureFacts of(Integer minPeople, int sold, String state, LocalDate startDate) {
        LocalDate decision = minPeople != null && startDate != null ? startDate.minusDays(MIN_DECISION_DAYS) : null;
        return new TourDepartureFacts(minPeople, sold, state, decision);
    }
}
