package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.exception.BusinessRuleException;
import jakarta.persistence.EntityManager;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

/**
 * Abuse check 01.01.2027: one customer could block the last seats or rooms for free by placing unpaid orders again and
 * again (each holds its stock for the payment window). A customer may have at most {@code waylo.orders.max-open-unpaid}
 * PENDING orders with live holds (expired and cancelled ones do not count; a split order waiting for its shares is one
 * order of its owner). The check runs before any hold, under a per-customer transaction lock, so two parallel requests
 * at the limit cannot both pass (the lock is held until the creating transaction commits). 0 = no limit.
 */
@Component
public class OpenOrderLimit {

    public static final String CODE = "TOO_MANY_OPEN_ORDERS";

    /** Per-customer lock until the transaction ends (PostgreSQL advisory lock). */
    static final String LOCK_SQL = "SELECT CAST(pg_advisory_xact_lock(hashtextextended(:key, 0)) AS text)";
    /** Open unpaid orders with live holds of one customer. */
    static final String COUNT_SQL = "SELECT count(*) FROM orders WHERE customer_id = :customer AND status = 'PENDING'"
            + " AND (hold_expires_at IS NULL OR hold_expires_at > :now)";

    public static final String SPLIT_CODE = "TOO_MANY_OPEN_SPLITS";
    /** Open splits of one owner (the split holds its stock until the split deadline, 24 h by default). */
    static final String COUNT_SPLITS_SQL = "SELECT count(*) FROM order_splits s JOIN orders o ON o.id = s.order_id"
            + " WHERE s.owner_id = :owner AND s.status = 'OPEN' AND s.deadline_at > now() AND o.status = 'PENDING'";

    private final EntityManager em;
    private final int max;
    private final int maxSplits;

    public OpenOrderLimit(EntityManager em, @Value("${waylo.orders.max-open-unpaid:5}") int max,
                          @Value("${waylo.orders.max-open-unpaid-splits:2}") int maxSplits) {
        this.em = em;
        this.max = max;
        this.maxSplits = maxSplits;
    }

    static String splitText(int max) {
        return "Bölüşerek ödenmeyi bekleyen " + max + " siparişiniz var. Yeni bir siparişi bölüşmek için önce birinin ödenmesini bekleyin ya da birini iptal edin.";
    }

    /**
     * A split keeps the holds up to the split deadline instead of the 15-minute payment window, so an owner may have at
     * most {@code waylo.orders.max-open-unpaid-splits} open splits (inside the limit of open orders). Call inside the
     * transaction that opens the split, before the holds are extended. 0 = no limit.
     */
    public void checkSplit(UUID ownerId) {
        if (maxSplits <= 0 || ownerId == null) return;
        em.createNativeQuery(LOCK_SQL).setParameter("key", "open-splits:" + ownerId).getSingleResult();
        Number open = (Number) em.createNativeQuery(COUNT_SPLITS_SQL).setParameter("owner", ownerId).getSingleResult();
        if (open.longValue() >= maxSplits) {
            throw new BusinessRuleException(SPLIT_CODE, splitText(maxSplits), Map.of("max", maxSplits, "ordersPath", "/orders"));
        }
    }

    static String text(int max) {
        return "Ödeme bekleyen " + max + " siparişiniz var. Yeni sipariş için birini ödeyin ya da iptal edin.";
    }

    /** Call inside the creating transaction, before any hold is taken. */
    public void check(UUID customerId) {
        if (max <= 0 || customerId == null) return;
        em.createNativeQuery(LOCK_SQL).setParameter("key", "open-orders:" + customerId).getSingleResult();
        Number open = (Number) em.createNativeQuery(COUNT_SQL).setParameter("customer", customerId)
                .setParameter("now", Instant.now()).getSingleResult();
        if (open.longValue() >= max) {
            throw new BusinessRuleException(CODE, text(max), Map.of("max", max, "ordersPath", "/orders"));
        }
    }
}
