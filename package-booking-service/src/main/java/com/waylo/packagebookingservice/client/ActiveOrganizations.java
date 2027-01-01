package com.waylo.packagebookingservice.client;

import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/**
 * ORG-SUSPEND (hog 01.01.2027): which companies may sell now. One source: auth-service active-ids, refreshed every 30 s;
 * when auth does not answer the last answer counts for at most 60 s, then nothing is for sale (fail closed).
 */
@Component
public class ActiveOrganizations {

    static final Duration REFRESH = Duration.ofSeconds(30);
    static final Duration MAX_AGE = Duration.ofSeconds(60);
    /** hog 01.01.2027: a missing company is asked fresh once before a no, at most one fresh question per second for all. */
    static final Duration FRESH_GAP = Duration.ofSeconds(1);
    private volatile Instant lastFresh;

    private final AuthOrganizationClient auth;
    private final Clock clock;
    private volatile Set<UUID> active;
    private volatile Instant loadedAt;

    public ActiveOrganizations(AuthOrganizationClient auth, Clock clock) {
        this.auth = auth;
        this.clock = clock;
    }

    /** Empty set when the status cannot be known (fail closed). */
    public Set<UUID> ids() {
        Instant now = clock.instant();
        Set<UUID> snap = active;
        Instant at = loadedAt;
        if (snap != null && at != null && now.isBefore(at.plus(REFRESH))) return snap;
        try {
            List<UUID> fresh = auth.activeIds();
            if (fresh != null) {
                active = snap = Set.copyOf(new HashSet<>(fresh));
                loadedAt = now;
                return snap;
            }
        } catch (RuntimeException e) {
            // the last answer still counts for a minute
        }
        if (snap != null && at != null && now.isBefore(at.plus(MAX_AGE))) return snap;
        return Set.of();
    }

    /** A yes may come from the cache, a no never: a company missing there is asked fresh (rate limited) before the no. */
    public boolean isActive(UUID organizationId) {
        if (organizationId == null) return false;
        if (ids().contains(organizationId)) return true;
        Instant now = clock.instant();
        synchronized (this) {
            if (lastFresh != null && now.isBefore(lastFresh.plus(FRESH_GAP))) return active != null && active.contains(organizationId);
            lastFresh = now;
        }
        try {
            List<UUID> fresh = auth.activeIds();
            if (fresh != null) {
                active = Set.copyOf(new HashSet<>(fresh));
                loadedAt = now;
                return active.contains(organizationId);
            }
        } catch (RuntimeException e) {
            // auth did not answer: stays no
        }
        return false;
    }
}
