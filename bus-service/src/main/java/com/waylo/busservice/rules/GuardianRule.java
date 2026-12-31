package com.waylo.busservice.rules;

import java.time.LocalDate;
import java.time.Period;

/**
 * DECISIONS-3112 section 3.1: the age of a passenger counts on the departure day (Europe/Istanbul, the caller passes
 * that local date). Under 18 travels only with a guardian. Pure and small on purpose: the tour lane copies it.
 */
public final class GuardianRule {

    public static final int ADULT_AGE = 18;
    /** Oldest birth date still accepted, in years before the departure day. */
    public static final int MAX_AGE = 120;

    private GuardianRule() { }

    /** Full years on {@code day}. A birthday on 29 February counts on 1 March in other years (Period semantics). */
    public static int ageOn(LocalDate birthDate, LocalDate day) {
        return Period.between(birthDate, day).getYears();
    }

    /** True for a date after the departure day or more than {@link #MAX_AGE} years before it (and for null). */
    public static boolean impossible(LocalDate birthDate, LocalDate day) {
        return birthDate == null || birthDate.isAfter(day) || birthDate.isBefore(day.minusYears(MAX_AGE));
    }

    /** True when the passenger is under 18 on the departure day and so needs a guardian. */
    public static boolean needsGuardian(LocalDate birthDate, LocalDate day) {
        return ageOn(birthDate, day) < ADULT_AGE;
    }
}
