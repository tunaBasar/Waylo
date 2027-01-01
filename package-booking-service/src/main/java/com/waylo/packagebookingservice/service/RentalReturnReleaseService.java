package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.client.PaymentEscrowClient;
import com.waylo.packagebookingservice.domain.Order;
import com.waylo.packagebookingservice.domain.OrderItem;
import com.waylo.packagebookingservice.event.OrderEventPublisher;
import com.waylo.packagebookingservice.event.OrderItemRedeemedEvent;
import com.waylo.packagebookingservice.repository.CarReturnItemRepository;
import com.waylo.packagebookingservice.repository.OrderRepository;
import com.waylo.packagebookingservice.repository.VoucherRepository;
import com.waylo.packagebookingservice.domain.VoucherStatus;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * DECISIONS-3112 1.4: the company's return record opens the money of a CAR item exactly once.
 * <ol>
 *   <li>{@link #recordReturn} (Kafka, carRentalReturned) stamps return_recorded_at once; a redelivery or a correction of
 *       the record changes nothing.</li>
 *   <li>{@link #release} locks the item, releases the escrow (payment-service release is idempotent), stamps
 *       return_released_at and writes the loyalty event the scan sent before, in one transaction. A payment outage leaves
 *       return_released_at empty ("Para açılıyor") and the job retries every minute until it works.</li>
 * </ol>
 * Items scanned before this change (picked_up_at empty) were released at the scan: they get return_recorded_at only, no
 * second release and no second loyalty event. Extra charges and damage never change the released amount.
 */
@Service
public class RentalReturnReleaseService {

    private static final Logger log = LoggerFactory.getLogger(RentalReturnReleaseService.class);

    private final CarReturnItemRepository items;
    private final OrderRepository orders;
    private final PaymentEscrowClient payment;
    private final OrderEventPublisher events;
    private final VoucherRepository vouchers;
    private final TransactionTemplate tx;
    private final Clock clock;

    public RentalReturnReleaseService(CarReturnItemRepository items, OrderRepository orders, PaymentEscrowClient payment,
                                      OrderEventPublisher events, VoucherRepository vouchers, PlatformTransactionManager txManager,
                                      Clock businessClock) {
        this.items = items;
        this.vouchers = vouchers;
        this.orders = orders;
        this.payment = payment;
        this.events = events;
        this.tx = new TransactionTemplate(txManager);
        this.clock = businessClock;
    }

    /** Returns the ids of the items whose money is due now (picked up under the new rule, not released, not cancelled). */
    public List<UUID> recordReturn(UUID rentalId) {
        return recordReturn(rentalId, null);
    }

    /**
     * s2-3 (01.01.2027, #ef3c41d0): car-rental-service says the car was handed over (rentalPickedUpAt) while this item has no
     * pickup and its voucher was never redeemed, i.e. the scan's transaction rolled back after car-rental-service stored the
     * pickup. Such an item is no legacy item (those were released at their scan and their voucher is REDEEMED): it takes the
     * pickup of the rental so the return record releases its money. A legacy item stays as it was.
     */
    public List<UUID> recordReturn(UUID rentalId, Instant rentalPickedUpAt) {
        List<UUID> due = tx.execute(status -> {
            List<UUID> out = new java.util.ArrayList<>();
            for (OrderItem found : items.findCarByRental(rentalId)) {
                OrderItem item = items.findByIdForUpdate(found.getId()).orElse(null);
                if (item == null) continue;
                if (rentalPickedUpAt != null) adoptLocked(item, rentalPickedUpAt);
                if (item.getReturnRecordedAt() == null) {
                    item.setReturnRecordedAt(clock.instant());
                    items.save(item);
                }
                if (item.getPickedUpAt() != null && item.getReturnReleasedAt() == null && item.getCancelOutcome() == null) {
                    out.add(item.getId());
                }
            }
            return out;
        });
        return due == null ? List.of() : due;
    }

    /**
     * s2-3: stores car-rental-service's pickup on an item whose scan was lost (voucher not REDEEMED, no pickup, not
     * cancelled). True when this call stored it; an item already picked up or a legacy item is left alone (idempotent).
     */
    public boolean adoptPickup(UUID itemId, Instant rentalPickedUpAt) {
        if (rentalPickedUpAt == null) return false;
        Boolean done = tx.execute(status -> {
            OrderItem item = items.findByIdForUpdate(itemId).orElse(null);
            return item != null && adoptLocked(item, rentalPickedUpAt);
        });
        return Boolean.TRUE.equals(done);
    }

    private boolean adoptLocked(OrderItem item, Instant rentalPickedUpAt) {
        if (item.getPickedUpAt() != null || item.getCancelOutcome() != null) return false;
        boolean notScanned = vouchers.findByOrderItemId(item.getId()).map(v -> v.getStatus() != VoucherStatus.REDEEMED).orElse(false);
        if (!notScanned) return false; // legacy: released at its scan
        item.setPickedUpAt(rentalPickedUpAt);
        items.save(item);
        log.error("Car item {} was handed over in car-rental-service at {} but its scan was not stored; pickup taken over",
                item.getId(), rentalPickedUpAt);
        return true;
    }

    /** Releases one item once. True when this call released it, false when there was nothing to do. Throws on outage. */
    public boolean release(UUID itemId) {
        Boolean done = tx.execute(status -> {
            OrderItem item = items.findByIdForUpdate(itemId).orElse(null);
            if (item == null || item.getPickedUpAt() == null || item.getReturnRecordedAt() == null
                    || item.getReturnReleasedAt() != null || item.getReturnReleaseBlocked() != null
                    || item.getCancelOutcome() != null) {
                return false;
            }
            try {
                payment.release(item.getId()); // idempotent HELD -> RELEASED; an outage rolls this transaction back
            } catch (com.waylo.packagebookingservice.exception.PaymentUnavailableException e) {
                int http = httpStatusOf(e);
                if (http != 409) {
                    // 400/401/403/404 are a fault on our side (token, deploy): retried with a pause, logged as error by releaseDue
                    throw e;
                }
                block(item, "PAYMENT_CONFLICT");
                return false;
            } catch (com.waylo.packagebookingservice.exception.BusinessRuleException finalAnswer) {
                // 422 is final (e.g. ESCROW_ALREADY_REFUNDED after a staff refund): stored, no loyalty, the run goes on
                block(item, finalAnswer.getRuleCode() == null ? "PAYMENT_REJECTED" : finalAnswer.getRuleCode());
                return false;
            }
            Instant now = clock.instant();
            item.setReturnReleasedAt(now);
            items.save(item);
            Order order = orders.findById(item.getOrderId()).orElse(null);
            if (order != null) {
                events.publishOrderItemRedeemed(new OrderItemRedeemedEvent(order.getId(), item.getId(), order.getCustomerId(),
                        item.getCurrency(), VoucherRedemptionService.earnBase(item)));
            }
            return true;
        });
        return Boolean.TRUE.equals(done);
    }

    /** Only 409 and 422 of payment-service are final for one item; everything else is retried. */
    private void block(OrderItem item, String code) {
        item.setReturnReleaseBlocked(code.substring(0, Math.min(60, code.length())));
        items.save(item);
        log.warn("Car item {} not released, payment answered {}", item.getId(), item.getReturnReleaseBlocked());
    }

    /** PaymentFeignConfig puts "HTTP nnn" into the message of a non-422 answer; 0 when there is none (no connection). */
    static int httpStatusOf(RuntimeException e) {
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("HTTP (\\d{3})").matcher(String.valueOf(e.getMessage()));
        return m.find() ? Integer.parseInt(m.group(1)) : 0;
    }

    /** Tries a release now; a failure is logged and left to the job. */
    public void releaseQuietly(UUID itemId) {
        try {
            if (release(itemId)) log.info("Car item {} released after the return record", itemId);
        } catch (RuntimeException e) {
            log.warn("Release of car item {} failed, the job retries: {}", itemId, e.getMessage());
        }
    }

    @Scheduled(fixedDelayString = "${waylo.car.return-release-interval-ms:60000}", initialDelay = 45000)
    public void scheduled() {
        int n = releaseDue();
        if (n > 0) log.info("Car return release job released {} item(s)", n);
    }

    /**
     * Returns how many items were released in this run. A 4xx of one item (a fault on our side, e.g. its escrow item is
     * missing) pauses only that item, growing from 30 s to 30 min, and the run goes on; payment unreachable or a 5xx stops
     * the run. The pause is kept in memory (a restart retries at once): no migration number was free for this lane.
     */
    public int releaseDue() {
        int n = 0;
        Instant now = clock.instant();
        for (UUID id : items.findReleaseDue()) {
            Pause p = paused.get(id);
            if (p != null && p.until().isAfter(now)) continue;
            try {
                if (release(id)) n++;
                paused.remove(id);
            } catch (RuntimeException e) {
                int http = httpStatusOf(e);
                if (http >= 400 && http < 500) {
                    int attempts = p == null ? 1 : p.attempts() + 1;
                    paused.put(id, new Pause(attempts, now.plus(pause(attempts - 1))));
                    log.error("Car return release of item {} refused with HTTP {} ({} times), next try later", id, http, attempts);
                    continue;
                }
                log.warn("Car return release of item {} failed, will retry: {}", id, e.getMessage());
                break;
            }
        }
        return n;
    }

    private record Pause(int attempts, Instant until) { }

    private final java.util.Map<UUID, Pause> paused = new java.util.concurrent.ConcurrentHashMap<>();

    static final java.time.Duration MAX_PAUSE = java.time.Duration.ofMinutes(30);

    /** Same growth as CarLicenceRefundService: 30 s, 1 min, 2 min ... at most 30 min. */
    static java.time.Duration pause(int attempts) {
        long s = 30L << Math.min(attempts, 10);
        return java.time.Duration.ofSeconds(Math.min(s, MAX_PAUSE.toSeconds()));
    }
}
