package com.waylo.authservice.service;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Wrong passwords per account AND client address (abuse check 01.01.2027). Five wrong tries from one address lock that
 * address out of that account for the lock time; the account as a whole is only locked (for everybody, as before) at a
 * clearly higher number of wrong tries from all addresses together. So a stranger can no longer keep a customer out with
 * five guesses, and guessing from one address stops exactly as early as before. Kept in memory (one auth-service), the
 * gateway's per-address login limit stays in front. Without a client address every caller counts as one address, which is
 * the old per-account rule.
 */
@Component
public class LoginAttempts {

    static final int MAX_ENTRIES = 100_000;

    private record Entry(int failures, Instant lockedUntil, Instant touched) {}

    private final Map<String, Entry> byAddress = new ConcurrentHashMap<>();
    private final int perAddress;
    private final Duration lock;
    private Clock clock = Clock.systemUTC();

    public LoginAttempts(@Value("${waylo.login.max-attempts:5}") int perAddress,
                         @Value("${waylo.login.lock-minutes:15}") int lockMinutes) {
        this.perAddress = perAddress;
        this.lock = Duration.ofMinutes(lockMinutes);
    }

    /** Tests only. */
    void useClock(Clock c) { this.clock = c; }

    private static String key(UUID userId, String ip) {
        return userId + "|" + (ip == null || ip.isBlank() ? "-" : ip.trim());
    }

    /** True while this address is locked out of this account. */
    public boolean locked(UUID userId, String ip) {
        Entry e = byAddress.get(key(userId, ip));
        return e != null && e.lockedUntil() != null && e.lockedUntil().isAfter(clock.instant());
    }

    /** One wrong password from this address; true when this address is now locked out of the account. */
    public boolean failed(UUID userId, String ip) {
        Instant now = clock.instant();
        if (byAddress.size() >= MAX_ENTRIES) prune(now);
        Entry e = byAddress.compute(key(userId, ip), (k, old) -> {
            int n = (old == null || (old.lockedUntil() != null && !old.lockedUntil().isAfter(now)) ? 0 : old.failures()) + 1;
            return n >= perAddress ? new Entry(0, now.plus(lock), now) : new Entry(n, null, now);
        });
        return e.lockedUntil() != null;
    }

    /** The right password from this address clears its counter. */
    public void succeeded(UUID userId, String ip) {
        byAddress.remove(key(userId, ip));
    }

    private void prune(Instant now) {
        Instant stale = now.minus(lock);
        byAddress.entrySet().removeIf(en -> en.getValue().touched().isBefore(stale)
                && (en.getValue().lockedUntil() == null || !en.getValue().lockedUntil().isAfter(now)));
    }
}
