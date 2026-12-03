package com.waylo.carrentalservice.rules;

import org.junit.jupiter.api.Test;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.function.BiPredicate;

import static org.assertj.core.api.Assertions.assertThat;

class FreeWindowsTest {

    static final LocalDateTime PICKUP = LocalDateTime.of(2026, 12, 1, 10, 0);
    static final LocalDateTime RETURN = LocalDateTime.of(2026, 12, 8, 10, 0);

    /** Free whenever [from, until) does not overlap any busy period. */
    private static BiPredicate<LocalDateTime, LocalDateTime> freeExcept(LocalDateTime... busyFromUntil) {
        List<LocalDateTime[]> busy = new ArrayList<>();
        for (int i = 0; i < busyFromUntil.length; i += 2) busy.add(new LocalDateTime[] {busyFromUntil[i], busyFromUntil[i + 1]});
        return (from, until) -> busy.stream().noneMatch(b -> b[0].isBefore(until) && b[1].isAfter(from));
    }

    @Test
    void firstFreeStretchInsideThePeriodIsExtendedAsFarAsItStaysFree() {
        // busy 1-4 Dec (the Antalya case), free from the 4th to the end of the requested period
        var w = FreeWindows.find(PICKUP, RETURN, freeExcept(PICKUP, LocalDateTime.of(2026, 12, 4, 10, 0)));
        assertThat(w).contains(new FreeWindows.Window(LocalDateTime.of(2026, 12, 4, 10, 0), RETURN));
    }

    @Test
    void stretchStopsWhereTheNextBookingStarts() {
        var w = FreeWindows.find(PICKUP, RETURN, freeExcept(PICKUP, LocalDateTime.of(2026, 12, 3, 10, 0),
                LocalDateTime.of(2026, 12, 6, 10, 0), RETURN.plusDays(10)));
        assertThat(w).contains(new FreeWindows.Window(LocalDateTime.of(2026, 12, 3, 10, 0), LocalDateTime.of(2026, 12, 6, 10, 0)));
    }

    @Test
    void stretchIsAtLeastOneDay() {
        // only 12 hours free between two bookings: not a stretch
        var w = FreeWindows.find(PICKUP, PICKUP.plusDays(3), freeExcept(PICKUP, PICKUP.plusDays(1),
                PICKUP.plusDays(1).plusHours(12), PICKUP.plusDays(40)));
        assertThat(w).isEmpty();
    }

    @Test
    void wholePeriodBusyFallsBackToTheFirstFreeStretchOfTheRequestedLengthWithin30Days() {
        var w = FreeWindows.find(PICKUP, RETURN, freeExcept(PICKUP.minusDays(1), RETURN.plusDays(2)));
        // first start whose 7 day window clears the booking that ends on the 10th at 10:00
        assertThat(w).contains(new FreeWindows.Window(LocalDateTime.of(2026, 12, 10, 10, 0), LocalDateTime.of(2026, 12, 17, 10, 0)));
    }

    @Test
    void nothingFreeWithin30DaysGivesEmpty() {
        Optional<FreeWindows.Window> w = FreeWindows.find(PICKUP, RETURN, (from, until) -> false);
        assertThat(w).isEmpty();
    }

    @Test
    void shortRequestedPeriodUnderOneDayStillSearchesAhead() {
        var w = FreeWindows.find(PICKUP, PICKUP.plusHours(5), freeExcept(PICKUP.minusDays(1), PICKUP.plusDays(2)));
        assertThat(w).contains(new FreeWindows.Window(PICKUP.plusDays(2), PICKUP.plusDays(2).plusHours(5)));
    }
}
