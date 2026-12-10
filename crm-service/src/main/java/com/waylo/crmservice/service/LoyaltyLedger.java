package com.waylo.crmservice.service;

import com.waylo.crmservice.domain.Customer;
import com.waylo.crmservice.domain.LoyaltyTransaction;
import com.waylo.crmservice.domain.LoyaltyTransaction.Type;
import com.waylo.crmservice.exception.BusinessRuleException;
import com.waylo.crmservice.exception.InvalidRequestException;
import com.waylo.crmservice.exception.ResourceNotFoundException;
import com.waylo.crmservice.repository.CustomerRepository;
import com.waylo.crmservice.repository.LoyaltyTransactionRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Loyalty ledger (LOYALTY-CONTRACT.md sections 1, 3.1, 3.4, 4). Every balance change locks the customer row, checks the
 * idempotency key under the lock and writes its ledger row in the same transaction. Balances never go below zero.
 * Value: 100 points = 1,00 TL, spent in steps of 100, at most half of the order total, TRY only.
 */
@Service
public class LoyaltyLedger {

    public static final int STEP = 100;
    /** points per 1 TRY of discount */
    public static final int POINTS_PER_TL_OFF = 100;

    public record Balance(UUID customerId, int points, int heldPoints, BigDecimal valueTl) { }

    /** maxPoints: what this order may use (balance, 50 % cap and 100-point steps applied). */
    public record Quote(int balance, int maxPoints, BigDecimal maxDiscount, String currency) { }

    public record Entry(UUID id, Type type, int points, UUID orderId, UUID orderItemId, String note, Instant createdAt) {
        static Entry of(LoyaltyTransaction t) {
            return new Entry(t.getId(), t.getType(), t.getPoints(), t.getOrderId(), t.getOrderItemId(), t.getNote(), t.getCreatedAt());
        }
    }

    private final CustomerRepository customers;
    private final LoyaltyTransactionRepository ledger;
    private final Duration holdTtl;

    public LoyaltyLedger(CustomerRepository customers, LoyaltyTransactionRepository ledger,
                         @Value("${waylo.crm.loyalty.hold-ttl-minutes:90}") long holdTtlMinutes) {
        this.customers = customers;
        this.ledger = ledger;
        this.holdTtl = Duration.ofMinutes(Math.max(1, holdTtlMinutes));
    }

    // ---- read ------------------------------------------------------------------------------------------------

    @Transactional(readOnly = true)
    public Balance balance(UUID customerId) {
        Customer c = customers.findById(customerId).orElseThrow(() -> new ResourceNotFoundException("Customer", "id", customerId));
        return new Balance(c.getId(), c.getLoyaltyPoints(), c.getHeldPoints(), valueOf(c.getLoyaltyPoints()));
    }

    @Transactional(readOnly = true)
    public List<Entry> history(UUID customerId, int page, int size) {
        int s = Math.min(Math.max(size, 1), 100);
        return ledger.findByCustomerIdOrderByCreatedAtDesc(customerId, PageRequest.of(Math.max(page, 0), s))
                .map(this::withOwnPoints).getContent();
    }

    /** A COMMIT row stores 0 (the balance already dropped at the HOLD); the history shows the points it spent, taken from its hold. */
    private Entry withOwnPoints(LoyaltyTransaction t) {
        Entry e = Entry.of(t);
        if (t.getType() != Type.COMMIT || t.getPoints() != 0 || t.getOrderId() == null) return e;
        return ledger.findByIdempotencyKey("hold:" + t.getOrderId())
                .map(h -> new Entry(e.id(), e.type(), h.getPoints(), e.orderId(), e.orderItemId(), e.note(), e.createdAt()))
                .orElse(e);
    }

    @Transactional(readOnly = true)
    public List<Entry> forOrder(UUID orderId) {
        return ledger.findByOrderIdOrderByCreatedAtAsc(orderId).stream().map(Entry::of).toList();
    }

    /** Same, only the rows of this customer (customer-facing order detail). */
    @Transactional(readOnly = true)
    public List<Entry> forOrder(UUID orderId, UUID customerId) {
        return ledger.findByOrderIdOrderByCreatedAtAsc(orderId).stream()
                .filter(t -> t.getCustomerId().equals(customerId)).map(Entry::of).toList();
    }

    /** Section 3.1: the most points an order of this total (after other discounts) may use. */
    @Transactional(readOnly = true)
    public Quote quote(UUID customerId, BigDecimal orderTotal, String currency) {
        int balance = customers.findById(customerId).map(Customer::getLoyaltyPoints).orElse(0);
        int max = "TRY".equalsIgnoreCase(currency) ? Math.min(roundDown(balance), capFor(orderTotal)) : 0;
        return new Quote(balance, max, valueOf(max), currency);
    }

    /** Points worth half the total, in whole 100-point steps (12,99 TL max discount -> 1.200 points). */
    public static int capFor(BigDecimal orderTotal) {
        if (orderTotal == null || orderTotal.signum() <= 0) return 0;
        BigDecimal half = orderTotal.divide(BigDecimal.valueOf(2), 2, RoundingMode.FLOOR);
        long pts = half.multiply(BigDecimal.valueOf(POINTS_PER_TL_OFF)).setScale(0, RoundingMode.FLOOR).longValueExact();
        return roundDown((int) Math.min(pts, Integer.MAX_VALUE));
    }

    public static BigDecimal valueOf(int points) {
        return BigDecimal.valueOf(points).divide(BigDecimal.valueOf(POINTS_PER_TL_OFF), 2, RoundingMode.FLOOR);
    }

    static int roundDown(int points) {
        return points <= 0 ? 0 : points - points % STEP;
    }

    // ---- spending (section 3.4) ------------------------------------------------------------------------------

    /** Creating the order reserves the points. Idempotent by order id; a replay with other points is a conflict. */
    @Transactional
    public Entry hold(UUID customerId, UUID orderId, int points, BigDecimal orderTotal, String currency) {
        if (orderId == null || customerId == null) throw new InvalidRequestException("LOYALTY_INVALID", "customerId and orderId are required");
        String key = "hold:" + orderId;
        Customer c = lock(customerId);
        Optional<LoyaltyTransaction> prior = ledger.findByIdempotencyKey(key);
        if (prior.isPresent()) {
            if (-prior.get().getPoints() != points || !prior.get().getCustomerId().equals(customerId)) {
                throw new BusinessRuleException("LOYALTY_HOLD_CONFLICT", "Bu sipariş için farklı bir puan kullanımı zaten kayıtlı.");
            }
            return Entry.of(prior.get());
        }
        if (!"TRY".equalsIgnoreCase(currency)) throw new BusinessRuleException("LOYALTY_CURRENCY", "Puanlar yalnız TL siparişlerde kullanılabilir.");
        if (points <= 0 || points % STEP != 0) throw new BusinessRuleException("LOYALTY_STEP", "Puanlar 100'ün katları olarak kullanılır.");
        if (points > capFor(orderTotal)) throw new BusinessRuleException("LOYALTY_CAP", "Puanla siparişin en fazla yarısı ödenebilir.");
        if (points > c.getLoyaltyPoints()) throw new BusinessRuleException("LOYALTY_INSUFFICIENT", "Yeterli puanınız yok.");
        c.setLoyaltyPoints(c.getLoyaltyPoints() - points);
        c.setHeldPoints(c.getHeldPoints() + points);
        customers.save(c);
        return Entry.of(ledger.saveAndFlush(new LoyaltyTransaction(customerId, Type.HOLD, -points, orderId, null, key, null, null)));
    }

    /** Captured payment: the held points are spent. No hold, or already released: nothing to do. Idempotent. */
    @Transactional
    public Optional<Entry> commit(UUID orderId) {
        LoyaltyTransaction hold = ledger.findByIdempotencyKey("hold:" + orderId).orElse(null);
        if (hold == null) return Optional.empty();
        Customer c = lock(hold.getCustomerId());
        Optional<LoyaltyTransaction> done = ledger.findByIdempotencyKey("commit:" + orderId);
        if (done.isPresent()) return done.map(Entry::of);
        if (ledger.findByIdempotencyKey("release:" + orderId).isPresent()) {
            throw new BusinessRuleException("LOYALTY_HOLD_RELEASED", "Bu siparişin puan blokesi kaldırılmış.");
        }
        int pts = -hold.getPoints();
        c.setHeldPoints(Math.max(0, c.getHeldPoints() - pts));
        customers.save(c);
        return Optional.of(Entry.of(ledger.saveAndFlush(new LoyaltyTransaction(c.getId(), Type.COMMIT, 0, orderId, null,
                "commit:" + orderId, pts + " puan harcandı", null))));
    }

    /** Failed, cancelled-before-payment or expired order: the held points go back. Committed holds stay. Idempotent. */
    @Transactional
    public Optional<Entry> release(UUID orderId) {
        LoyaltyTransaction hold = ledger.findByIdempotencyKey("hold:" + orderId).orElse(null);
        if (hold == null) return Optional.empty();
        Customer c = lock(hold.getCustomerId());
        Optional<LoyaltyTransaction> done = ledger.findByIdempotencyKey("release:" + orderId);
        if (done.isPresent()) return done.map(Entry::of);
        if (ledger.findByIdempotencyKey("commit:" + orderId).isPresent()) return Optional.empty();
        int pts = -hold.getPoints();
        c.setHeldPoints(Math.max(0, c.getHeldPoints() - pts));
        c.setLoyaltyPoints(c.getLoyaltyPoints() + pts);
        customers.save(c);
        return Optional.of(Entry.of(ledger.saveAndFlush(new LoyaltyTransaction(c.getId(), Type.RELEASE, pts, orderId, null,
                "release:" + orderId, null, null))));
    }

    /** Holds without commit/release created before the cutoff (the sweeper releases them, section 3.4). */
    @Transactional(readOnly = true)
    public List<UUID> staleHoldOrders() {
        return ledger.findStaleHolds(Instant.now().minus(holdTtl)).stream().map(LoyaltyTransaction::getOrderId).toList();
    }

    // ---- refunds (section 4) ---------------------------------------------------------------------------------

    /**
     * 4.1: a cancelled (part of an) item gives back its share of the committed points:
     * floor(itemPoints x refundAmount / paidAmount). A refund of 0 TL gives nothing back. Never more than committed minus
     * already returned for the order. Idempotent per key (package-booking: order item id, or item id + refund id).
     */
    @Transactional
    public Optional<Entry> returnPoints(UUID orderId, UUID orderItemId, int itemPoints, BigDecimal refundAmount,
                                        BigDecimal paidAmount, String key) {
        String k = "return:" + (key == null || key.isBlank() ? orderItemId : key);
        LoyaltyTransaction hold = ledger.findByIdempotencyKey("hold:" + orderId).orElse(null);
        if (hold == null || ledger.findByIdempotencyKey("commit:" + orderId).isEmpty()) return Optional.empty();
        Customer c = lock(hold.getCustomerId());
        Optional<LoyaltyTransaction> done = ledger.findByIdempotencyKey(k);
        if (done.isPresent()) return done.map(Entry::of);
        int pts = proportional(itemPoints, refundAmount, paidAmount);
        int alreadyReturned = ledger.findByOrderIdOrderByCreatedAtAsc(orderId).stream()
                .filter(t -> t.getType() == Type.RETURN).mapToInt(LoyaltyTransaction::getPoints).sum();
        pts = Math.min(pts, -hold.getPoints() - alreadyReturned);
        if (pts <= 0) return Optional.empty();
        c.setLoyaltyPoints(c.getLoyaltyPoints() + pts);
        customers.save(c);
        return Optional.of(Entry.of(ledger.saveAndFlush(new LoyaltyTransaction(c.getId(), Type.RETURN, pts, orderId, orderItemId,
                k, null, null))));
    }

    static int proportional(int itemPoints, BigDecimal refundAmount, BigDecimal paidAmount) {
        if (itemPoints <= 0 || refundAmount == null || refundAmount.signum() <= 0 || paidAmount == null || paidAmount.signum() <= 0) return 0;
        if (refundAmount.compareTo(paidAmount) >= 0) return itemPoints;
        return BigDecimal.valueOf(itemPoints).multiply(refundAmount).divide(paidAmount, 0, RoundingMode.FLOOR).intValue();
    }

    // ---- earning (section 2) and reversal (4.2) --------------------------------------------------------------

    /** Once per order item; points must already be computed (floor of paid TRY x points-per-try). */
    @Transactional
    public Optional<Entry> earn(UUID customerId, UUID orderId, UUID orderItemId, int points) {
        if (points <= 0 || orderItemId == null) return Optional.empty();
        String key = "earn:" + orderItemId;
        Customer c = customers.findByIdForUpdate(customerId).filter(Customer::isActive).orElse(null);
        if (c == null) return Optional.empty();
        if (ledger.findByIdempotencyKey(key).isPresent()) return Optional.empty();
        c.setLoyaltyPoints(c.getLoyaltyPoints() + points);
        customers.save(c);
        return Optional.of(Entry.of(ledger.saveAndFlush(new LoyaltyTransaction(customerId, Type.EARN, points, orderId, orderItemId,
                key, null, null))));
    }

    /** 4.2: an item that earned points was refunded later. Takes the balance at most to 0, the shortfall goes to note. */
    @Transactional
    public Optional<Entry> reverse(UUID orderItemId) {
        LoyaltyTransaction earned = ledger.findByIdempotencyKey("earn:" + orderItemId).orElse(null);
        if (earned == null) return Optional.empty();
        Customer c = lock(earned.getCustomerId());
        Optional<LoyaltyTransaction> done = ledger.findByIdempotencyKey("reversal:" + orderItemId);
        if (done.isPresent()) return done.map(Entry::of);
        int take = Math.min(earned.getPoints(), c.getLoyaltyPoints());
        int shortfall = earned.getPoints() - take;
        c.setLoyaltyPoints(c.getLoyaltyPoints() - take);
        customers.save(c);
        String note = shortfall > 0 ? "Eksik kalan " + shortfall + " puan geri alınamadı (bakiye yetersiz)" : null;
        return Optional.of(Entry.of(ledger.saveAndFlush(new LoyaltyTransaction(c.getId(), Type.REVERSAL, -take, earned.getOrderId(),
                orderItemId, "reversal:" + orderItemId, note, null))));
    }

    // ---- admin (section 5) -----------------------------------------------------------------------------------

    /** Manual +/- adjustment with a required reason. A minus larger than the balance is rejected. */
    @Transactional
    public Entry adjust(UUID customerId, int delta, String reason, String adminId, String requestKey) {
        if (delta == 0) throw new InvalidRequestException("LOYALTY_INVALID", "Puan değişikliği 0 olamaz");
        if (reason == null || reason.isBlank()) throw new InvalidRequestException("LOYALTY_REASON_REQUIRED", "Gerekçe zorunlu");
        if (reason.length() > 500) throw new InvalidRequestException("LOYALTY_INVALID", "Gerekçe en fazla 500 karakter olabilir");
        String key = "adjust:" + (requestKey == null || requestKey.isBlank() ? UUID.randomUUID() : requestKey.trim());
        Customer c = lock(customerId);
        Optional<LoyaltyTransaction> done = ledger.findByIdempotencyKey(key);
        if (done.isPresent()) return Entry.of(done.get());
        if (c.getLoyaltyPoints() + delta < 0) {
            throw new BusinessRuleException("LOYALTY_INSUFFICIENT", "Bakiye " + c.getLoyaltyPoints() + " puan, bu kadar düşülemez.");
        }
        c.setLoyaltyPoints(c.getLoyaltyPoints() + delta);
        customers.save(c);
        return Entry.of(ledger.saveAndFlush(new LoyaltyTransaction(customerId, Type.ADJUST, delta, null, null, key, reason.trim(), adminId)));
    }

    private Customer lock(UUID customerId) {
        return customers.findByIdForUpdate(customerId).orElseThrow(() -> new ResourceNotFoundException("Customer", "id", customerId));
    }
}
