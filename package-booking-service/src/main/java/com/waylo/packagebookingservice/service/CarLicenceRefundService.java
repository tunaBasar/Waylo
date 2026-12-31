package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.domain.OrderItem;
import com.waylo.packagebookingservice.domain.OrderItemVertical;
import com.waylo.packagebookingservice.repository.OrderItemRepository;
import jakarta.persistence.EntityManager;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.util.List;
import java.util.UUID;

/**
 * DECISIONS-3112 2.3: Waylo refunds a car item whose licence was not approved in time, through the seller/Waylo cancel path
 * ({@link OrderService#carrierCancelBus}, which covers CAR: FREE_CANCELLATION, every payer his share, points back, voucher
 * void, only that item). Work is kept in car_licence_refunds (V33):
 * <ul>
 *   <li>{@link #enqueue} is all the listener does, so a failing refund never blocks the events behind it;</li>
 *   <li>{@link #process} takes the voucher and item locks (same order as the customer's item cancel and the pickup scan)
 *   before it reads the item, so a customer cancel at the same moment ends in one refund and one mail;</li>
 *   <li>an outage (payment-service down, 5xx, timeout) is retried with a growing pause until it works; a final business
 *   answer (4xx: already settled or refunded by staff) or nothing left to refund ends the row.</li>
 * </ul>
 */
@Service
public class CarLicenceRefundService {

    static final String DEADLINE_TEXT = "Ehliyetiniz teslimden 24 saat öncesine kadar onaylanmadığı için araç kiralamanız "
            + "Waylo tarafından ücretsiz iptal edildi. Ödediğiniz tutarın tamamı iade edilir.";
    static final String CHECK_FAILED_TEXT = "Onaylanan ehliyet bilgileriniz bu aracın koşullarını karşılamadığı için araç "
            + "kiralamanız Waylo tarafından ücretsiz iptal edildi. Ödediğiniz tutarın tamamı iade edilir.";
    static final Duration MAX_PAUSE = Duration.ofMinutes(30);
    private static final Logger log = LoggerFactory.getLogger(CarLicenceRefundService.class);

    private final JdbcTemplate jdbc;
    private final TransactionTemplate tx;
    private final OrderService orderService;
    private final OrderItemRepository items;
    private final EntityManager em;
    private final Clock clock;

    public CarLicenceRefundService(JdbcTemplate jdbc, PlatformTransactionManager txManager, OrderService orderService,
                                   OrderItemRepository items, EntityManager em) {
        this.jdbc = jdbc;
        this.tx = new TransactionTemplate(txManager);
        this.orderService = orderService;
        this.items = items;
        this.em = em;
        this.clock = Clock.systemUTC();
    }

    static String text(String reason) {
        return "LICENCE_CHECK_FAILED".equals(reason) ? CHECK_FAILED_TEXT : DEADLINE_TEXT;
    }

    /** Idempotent: a redelivered event adds nothing. */
    public void enqueue(UUID rentalId, String reason) {
        tx.executeWithoutResult(s -> jdbc.update("INSERT INTO car_licence_refunds (rental_id, reason) VALUES (?, ?) "
                + "ON CONFLICT (rental_id) DO NOTHING", rentalId, reason == null ? "LICENCE_DEADLINE" : reason));
    }

    /** Rows due now, oldest first. */
    public List<UUID> due(int limit) {
        return tx.execute(s -> jdbc.queryForList("SELECT rental_id FROM car_licence_refunds WHERE done_at IS NULL "
                + "AND next_attempt_at <= ? ORDER BY next_attempt_at LIMIT ?", UUID.class, Timestamp.from(clock.instant()), limit));
    }

    /** One attempt. Returns true when the row is finished (now or before). Never throws. */
    public boolean process(UUID rentalId) {
        try {
            String outcome = tx.execute(s -> work(rentalId));
            return outcome != null;
        } catch (RuntimeException e) {
            if (isFinal(e)) {
                log.info("Licence refund of rental {} ended with a business answer: {}", rentalId, e.getMessage());
                tx.executeWithoutResult(s -> finish(rentalId, "FINAL_ANSWER", e.getMessage()));
                return true;
            }
            log.warn("Licence refund of rental {} failed, will retry: {}", rentalId, e.getMessage());
            tx.executeWithoutResult(s -> retryLater(rentalId, e.getMessage()));
            return false;
        }
    }

    /** Inside one transaction. Null when another worker holds the row or it is already done. */
    private String work(UUID rentalId) {
        List<String> reason = jdbc.queryForList("SELECT reason FROM car_licence_refunds WHERE rental_id = ? AND done_at IS NULL "
                + "FOR UPDATE SKIP LOCKED", String.class, rentalId);
        if (reason.isEmpty()) return null;
        List<OrderItem> car = items.findByFulfillmentRef(rentalId).stream()
                .filter(i -> i.getVertical() == OrderItemVertical.CAR).toList();
        for (OrderItem i : car) {
            items.lockVoucherOfItem(i.getId());
            items.lockItem(i.getId());
            em.refresh(i); // a customer cancel committed while we waited for the lock is seen now
        }
        String outcome = car.isEmpty() ? "NO_ORDER_ITEM" : "DONE";
        for (UUID orderId : car.stream().map(OrderItem::getOrderId).distinct().toList()) {
            orderService.carrierCancelBus(orderId, List.of(rentalId), text(reason.get(0)));
        }
        finish(rentalId, outcome, null);
        return outcome;
    }

    private void finish(UUID rentalId, String outcome, String error) {
        jdbc.update("UPDATE car_licence_refunds SET done_at = ?, outcome = ?, last_error = ?, attempts = attempts + 1 "
                + "WHERE rental_id = ?", Timestamp.from(clock.instant()), outcome, cut(error), rentalId);
    }

    private void retryLater(UUID rentalId, String error) {
        Integer attempts = jdbc.queryForObject("SELECT attempts FROM car_licence_refunds WHERE rental_id = ?", Integer.class, rentalId);
        Duration pause = pause(attempts == null ? 0 : attempts);
        jdbc.update("UPDATE car_licence_refunds SET attempts = attempts + 1, last_error = ?, next_attempt_at = ? WHERE rental_id = ?",
                cut(error), Timestamp.from(clock.instant().plus(pause)), rentalId);
    }

    /** 30 s, 1 min, 2 min, ... at most 30 min: retried until it works. */
    static Duration pause(int attempts) {
        long s = 30L << Math.min(attempts, 10);
        return Duration.ofSeconds(Math.min(s, MAX_PAUSE.toSeconds()));
    }

    /** A 4xx answer of payment-service (or another service) is a decision, not an outage. */
    static boolean isFinal(Throwable e) {
        for (Throwable t = e; t != null; t = t.getCause()) {
            if (t instanceof feign.FeignException f && f.status() >= 400 && f.status() < 500 && f.status() != 408 && f.status() != 429) {
                return true;
            }
            if (t instanceof com.waylo.packagebookingservice.exception.BusinessRuleException) return true;
        }
        return false;
    }

    private static String cut(String s) {
        return s == null ? null : s.length() > 500 ? s.substring(0, 500) : s;
    }
}
