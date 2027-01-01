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

    public boolean isActive(UUID organizationId) {
        return organizationId != null && ids().contains(organizationId);
    }
}
