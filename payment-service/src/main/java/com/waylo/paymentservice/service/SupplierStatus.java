package com.waylo.paymentservice.service;

import com.waylo.paymentservice.client.AuthAccessClient;
import com.waylo.paymentservice.client.OrderClient;
import com.waylo.paymentservice.exception.BusinessRuleException;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/**
 * ORG-SUSPEND (hog 01.01.2027): a suspended or rejected company sells nothing new. Before any money is taken for an order
 * (whole payment, share, hosted page) every hotel, car, bus and tour item must belong to an ACTIVE company. One source:
 * auth-service /internal/organizations/active-ids, refreshed every 30 s; when auth does not answer, the last answer is
 * used for at most 60 s, after that new payments fail closed (503-like 422 SUPPLIER_STATUS_UNAVAILABLE). Paid orders are
 * never touched here. Flights are sold by the platform seller and not checked.
 */
@Component
public class SupplierStatus {

    static final Duration REFRESH = Duration.ofSeconds(30);
    static final Duration MAX_AGE = Duration.ofSeconds(60);
    /** hog 01.01.2027: a company missing in the cached list is asked fresh once, at most one fresh question per second for all. */
    static final Duration FRESH_GAP = Duration.ofSeconds(1);
    private volatile Instant lastFresh;
    static final Set<String> CHECKED = Set.of("HOTEL", "CAR", "BUS", "TOUR");

    private final AuthAccessClient auth;
    private final Clock clock;
    private volatile Set<UUID> active;
    private volatile Instant loadedAt;

    public SupplierStatus(AuthAccessClient auth, Clock clock) {
        this.auth = auth;
        this.clock = clock;
    }

    Set<UUID> activeIds() {
        Instant now = clock.instant();
        Set<UUID> snap = active;
        Instant at = loadedAt;
        if (snap != null && at != null && now.isBefore(at.plus(REFRESH))) return snap;
        try {
            List<UUID> fresh = auth.activeOrganizationIds();
            if (fresh != null) {
                active = snap = new HashSet<>(fresh);
                loadedAt = now;
                return snap;
            }
        } catch (RuntimeException e) {
            // fall through: an answer younger than a minute still counts
        }
        if (snap != null && at != null && now.isBefore(at.plus(MAX_AGE))) return snap;
        throw new BusinessRuleException("SUPPLIER_STATUS_UNAVAILABLE",
                "Firmanın durumu şu an doğrulanamıyor, lütfen biraz sonra tekrar deneyin.");
    }

    /** The list asked fresh from auth (refreshing the cache); at most once per second for all callers, else the given list. */
    Set<UUID> freshIds(Set<UUID> cached) {
        Instant now = clock.instant();
        synchronized (this) {
            if (lastFresh != null && now.isBefore(lastFresh.plus(FRESH_GAP))) return active != null ? active : cached;
            lastFresh = now;
        }
        try {
            List<UUID> fresh = auth.activeOrganizationIds();
            if (fresh != null) {
                Set<UUID> s = new HashSet<>(fresh);
                active = s;
                loadedAt = now;
                return s;
            }
        } catch (RuntimeException e) {
            // auth did not answer: the cached answer stands (a missing company stays refused)
        }
        return cached;
    }

    /** 422 SUPPLIER_SUSPENDED when an item of the order belongs to a company that is not active. */
    public void requireActive(OrderClient.OrderDto order) {
        if (order == null || order.items() == null) return;
        Set<UUID> suppliers = new HashSet<>();
        for (OrderClient.OrderItemDto i : order.items()) {
            if (i.supplierOrganizationId() != null && i.vertical() != null && CHECKED.contains(i.vertical())) suppliers.add(i.supplierOrganizationId());
        }
        if (suppliers.isEmpty()) return;
        Set<UUID> ok = activeIds();
        // a yes may come from the cache, a no never: a company approved seconds ago is not in the 30 s old list yet
        if (!ok.containsAll(suppliers)) ok = freshIds(ok);
        for (UUID s : suppliers) {
            if (!ok.contains(s)) {
                throw new BusinessRuleException("SUPPLIER_SUSPENDED", "Bu işletme şu an satış yapmıyor, ödeme alınmadı.");
            }
        }
    }
}
