package com.waylo.hotelservice.client;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.UUID;

/**
 * Short TTL in-memory cache for the active-organization lookup used by the public hotel projection.
 * Only successful lookups are cached: when auth-service fails the exception propagates (callers fail
 * closed) and no stale value is served.
 */
@Component
public class ActiveOrganizationIdsCache {

    private final AuthAccessClient authAccessClient;
    private final long ttlNanos;

    private volatile List<UUID> cached;
    private volatile long loadedAtNanos;
    /** hog 01.01.2027: at most one fresh question per second for all callers of {@link #isActive}. */
    private volatile long lastFreshNanos = Long.MIN_VALUE / 2;

    public ActiveOrganizationIdsCache(AuthAccessClient authAccessClient,
                                      @Value("${hotel.public-projection.org-cache-ttl-seconds:30}") long ttlSeconds) {
        this.authAccessClient = authAccessClient;
        this.ttlNanos = ttlSeconds * 1_000_000_000L;
    }

    /**
     * A yes may come from the cache, a no never: a company missing in the cached list is asked fresh once (at most one fresh
     * question per second for all) before the no. Auth down: no (fail closed).
     */
    public boolean isActive(UUID organizationId) {
        if (organizationId == null) return false;
        List<UUID> snap;
        try {
            snap = get();
        } catch (RuntimeException e) {
            snap = null;
        }
        if (snap != null && snap.contains(organizationId)) return true;
        long now = System.nanoTime();
        synchronized (this) {
            if (now - lastFreshNanos < 1_000_000_000L) return false;
            lastFreshNanos = now;
        }
        try {
            List<UUID> fresh = authAccessClient.activeOrganizationIds();
            if (fresh == null) return false;
            cached = List.copyOf(fresh);
            loadedAtNanos = now;
            return cached.contains(organizationId);
        } catch (RuntimeException e) {
            return false;
        }
    }

    public List<UUID> get() {
        List<UUID> snapshot = cached;
        if (snapshot != null && ttlNanos > 0 && System.nanoTime() - loadedAtNanos < ttlNanos) {
            return snapshot;
        }
        List<UUID> fresh = authAccessClient.activeOrganizationIds();
        if (fresh == null) {
            return null;
        }
        cached = List.copyOf(fresh);
        loadedAtNanos = System.nanoTime();
        return cached;
    }
}
