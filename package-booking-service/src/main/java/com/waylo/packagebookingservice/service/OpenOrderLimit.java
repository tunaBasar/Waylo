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

    private final EntityManager em;
    private final int max;

    public OpenOrderLimit(EntityManager em, @Value("${waylo.orders.max-open-unpaid:5}") int max) {
        this.em = em;
        this.max = max;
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
