package com.waylo.crmservice.service;

import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;

/** Business clock of group requests (Europe/Istanbul days). Tests build it with a fixed clock. */
@Component
public class GroupClock {

    public static final ZoneId ZONE = ZoneId.of("Europe/Istanbul");

    private final Clock clock;

    public GroupClock() {
        this.clock = Clock.system(ZONE);
    }

    private GroupClock(Clock clock) {
        this.clock = clock;
    }

    public static GroupClock fixed(Clock clock) {
        return new GroupClock(clock);
    }

    public Instant now() { return clock.instant(); }

    public LocalDate today() { return LocalDate.now(clock.withZone(ZONE)); }
}
