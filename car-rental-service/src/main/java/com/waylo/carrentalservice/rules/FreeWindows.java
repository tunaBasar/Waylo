package com.waylo.carrentalservice.rules;

import java.time.Duration;
import java.time.LocalDateTime;
import java.util.Optional;
import java.util.function.BiPredicate;

/**
 * Nearest free dates for a category that is fully booked for the requested period (UX-FIXES-CONTRACT 8).
 * {@code free} answers "is at least one unit free for [from, until)" with the same rules as the offer search
 * (Availability.isFree, including the location chain buffers).
 */
public final class FreeWindows {

    public static final int SEARCH_DAYS = 30;

    public record Window(LocalDateTime from, LocalDateTime until) { }

    private FreeWindows() { }

    public static Optional<Window> find(LocalDateTime pickup, LocalDateTime ret, BiPredicate<LocalDateTime, LocalDateTime> free) {
        // 1. the first stretch of at least one day inside the requested period, extended day by day as far as it stays free
        for (LocalDateTime s = pickup; !s.plusDays(1).isAfter(ret); s = s.plusDays(1)) {
            if (!free.test(s, s.plusDays(1))) continue;
            LocalDateTime e = s.plusDays(1);
            while (!e.plusDays(1).isAfter(ret) && free.test(s, e.plusDays(1))) {
                e = e.plusDays(1);
            }
            return Optional.of(new Window(s, e));
        }
        // 2. else the first free stretch of the requested length within 30 days after the requested pickup
        Duration length = Duration.between(pickup, ret);
        for (int k = 1; k <= SEARCH_DAYS; k++) {
            LocalDateTime s = pickup.plusDays(k);
            LocalDateTime e = s.plus(length);
            if (free.test(s, e)) return Optional.of(new Window(s, e));
        }
        return Optional.empty();
    }
}
