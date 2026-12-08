package com.waylo.paymentservice.service;

import com.waylo.observability.BusinessMetrics;
import com.waylo.paymentservice.domain.LedgerAccount;
import com.waylo.paymentservice.domain.LedgerEntry;
import com.waylo.paymentservice.repository.LedgerEntryRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/** Writes balanced movements. Every method inserts legs of one group whose debits equal credits. Never updates or deletes. */
@Service
public class LedgerService {

    private final LedgerEntryRepository repository;

    public LedgerService(LedgerEntryRepository repository) {
        this.repository = repository;
    }

    /** Customer money enters escrow: DR CUSTOMER_PAYMENT, CR CUSTOMER_FUNDS_HELD. */
    @Transactional(propagation = Propagation.MANDATORY)
    public void recordCapture(UUID orderId, UUID orderItemId, BigDecimal gross, String currency, UUID correlationId) {
        List<Leg> legs = List.of(
                Leg.debit(LedgerAccount.CUSTOMER_PAYMENT, gross),
                Leg.credit(LedgerAccount.CUSTOMER_FUNDS_HELD, gross));
        write(orderId, orderItemId, currency, correlationId, "capture into escrow", legs);
    }

    /** Release without a platform-funded discount (charged = gross). */
    @Transactional(propagation = Propagation.MANDATORY)
    public void recordRelease(UUID orderId, UUID orderItemId, BigDecimal gross, BigDecimal supplier, BigDecimal commission,
                              String currency, UUID correlationId) {
        recordRelease(orderId, orderItemId, gross, supplier, commission, BigDecimal.ZERO, currency, correlationId);
    }

    /**
     * Release: DR CUSTOMER_FUNDS_HELD charged (what the customer paid), DR PLATFORM_DISCOUNT_COST platformCost (PLATFORM-funded promo),
     * CR SUPPLIER_PAYABLE supplier share, CR PLATFORM_COMMISSION commission. Balanced: charged + platformCost = supplier + commission.
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public void recordRelease(UUID orderId, UUID orderItemId, BigDecimal charged, BigDecimal supplier, BigDecimal commission,
                              BigDecimal platformCost, String currency, UUID correlationId) {
        recordRelease(orderId, orderItemId, charged, supplier, commission, platformCost, currency, correlationId, "release to supplier");
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void recordRelease(UUID orderId, UUID orderItemId, BigDecimal charged, BigDecimal supplier, BigDecimal commission,
                              BigDecimal platformCost, String currency, UUID correlationId, String description) {
        BigDecimal gross = charged;
        List<Leg> legs = new ArrayList<>();
        legs.add(Leg.debit(LedgerAccount.CUSTOMER_FUNDS_HELD, gross));
        if (platformCost != null && platformCost.signum() > 0) legs.add(Leg.debit(LedgerAccount.PLATFORM_DISCOUNT_COST, platformCost));
        legs.add(Leg.credit(LedgerAccount.SUPPLIER_PAYABLE, supplier));
        if (commission.signum() > 0) legs.add(Leg.credit(LedgerAccount.PLATFORM_COMMISSION, commission));
        // split bill allocation rows (SPLIT-BILL-CONTRACT.md 7.1) with a platform-funded discount can carry a -0.01 commission part
        if (commission.signum() < 0) legs.add(Leg.debit(LedgerAccount.PLATFORM_COMMISSION, commission.negate()));
        write(orderId, orderItemId, currency, correlationId, description, legs);
    }

    /** Refund of a held item: DR CUSTOMER_FUNDS_HELD, CR CUSTOMER_REFUND. */
    @Transactional(propagation = Propagation.MANDATORY)
    public void recordRefund(UUID orderId, UUID orderItemId, BigDecimal gross, String currency, UUID correlationId) {
        recordRefund(orderId, orderItemId, gross, currency, correlationId, "refund to customer");
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void recordRefund(UUID orderId, UUID orderItemId, BigDecimal gross, String currency, UUID correlationId, String description) {
        List<Leg> legs = List.of(
                Leg.debit(LedgerAccount.CUSTOMER_FUNDS_HELD, gross),
                Leg.credit(LedgerAccount.CUSTOMER_REFUND, gross));
        write(orderId, orderItemId, currency, correlationId, description, legs);
        BusinessMetrics.increment("waylo.payment.refunds");
    }

    /**
     * "Açık bilet" (BUS-COMPLIANCE-CONTRACT.md section 5.2): the charged amount stays with the platform as a debt to the
     * customer until the coupon is used. DR CUSTOMER_FUNDS_HELD, CR OPEN_TICKET_LIABILITY; the supplier gets nothing.
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public void recordOpenTicket(UUID orderId, UUID orderItemId, BigDecimal charged, String currency, UUID correlationId) {
        List<Leg> legs = List.of(
                Leg.debit(LedgerAccount.CUSTOMER_FUNDS_HELD, charged),
                Leg.credit(LedgerAccount.OPEN_TICKET_LIABILITY, charged));
        write(orderId, orderItemId, currency, correlationId, "open ticket (late bus cancellation)", legs);
    }

    /** True when the capture legs of this order item were already written (idempotency guard for repairs). */
    @Transactional(readOnly = true)
    public boolean hasCapture(UUID orderId, UUID orderItemId) {
        return repository.findByOrderIdOrderByOccurredAtAscEntryIdAsc(orderId).stream()
                .anyMatch(e -> orderItemId.equals(e.getOrderItemId()) && e.getAccount() == LedgerAccount.CUSTOMER_FUNDS_HELD
                        && e.getCreditAmount() != null && e.getCreditAmount().signum() > 0);
    }

    @Transactional(readOnly = true)
    public List<LedgerEntry> entriesOfOrder(UUID orderId) {
        return repository.findByOrderIdOrderByOccurredAtAscEntryIdAsc(orderId);
    }

    @Transactional(readOnly = true)
    public BigDecimal balanceOfOrder(UUID orderId) {
        return repository.balanceOfOrder(orderId);
    }

    /**
     * FLIGHT-AGENT-CONTRACT.md section 1.3: the service fee is platform revenue at capture, outside escrow.
     * DR CUSTOMER_PAYMENT, CR PLATFORM_SERVICE_FEE. Order level (no order item).
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public void recordServiceFee(UUID orderId, BigDecimal fee, String currency, UUID correlationId) {
        write(orderId, null, currency, correlationId, "service fee (platform revenue)", List.of(
                Leg.debit(LedgerAccount.CUSTOMER_PAYMENT, fee),
                Leg.credit(LedgerAccount.PLATFORM_SERVICE_FEE, fee)));
    }

    /** Section 1.4: airline, Waylo or admin cancel gives the fee of one order item back. DR PLATFORM_SERVICE_FEE, CR CUSTOMER_REFUND. */
    @Transactional(propagation = Propagation.MANDATORY)
    public void recordServiceFeeRefund(UUID orderId, UUID orderItemId, BigDecimal fee, String currency, UUID correlationId) {
        write(orderId, orderItemId, currency, correlationId, "service fee refund", List.of(
                Leg.debit(LedgerAccount.PLATFORM_SERVICE_FEE, fee),
                Leg.credit(LedgerAccount.CUSTOMER_REFUND, fee)));
    }

    /** True when the fee of this order item was already refunded (per item idempotency). */
    @Transactional(readOnly = true)
    public boolean serviceFeeRefunded(UUID orderId, UUID orderItemId) {
        return repository.findByOrderIdOrderByOccurredAtAscEntryIdAsc(orderId).stream()
                .anyMatch(e -> e.getAccount() == LedgerAccount.PLATFORM_SERVICE_FEE && orderItemId.equals(e.getOrderItemId())
                        && e.getDebitAmount().signum() > 0);
    }

    /** Fee booked for the order minus fee refunded (0 when none). */
    @Transactional(readOnly = true)
    public BigDecimal serviceFeeBalance(UUID orderId) {
        return repository.findByOrderIdOrderByOccurredAtAscEntryIdAsc(orderId).stream()
                .filter(e -> e.getAccount() == LedgerAccount.PLATFORM_SERVICE_FEE)
                .map(e -> e.getCreditAmount().subtract(e.getDebitAmount()))
                .reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    /** True when the service fee of the order was ever booked (idempotency guard of the capture). */
    @Transactional(readOnly = true)
    public boolean hasServiceFee(UUID orderId) {
        return repository.findByOrderIdOrderByOccurredAtAscEntryIdAsc(orderId).stream()
                .anyMatch(e -> e.getAccount() == LedgerAccount.PLATFORM_SERVICE_FEE && e.getCreditAmount().signum() > 0);
    }

    private void write(UUID orderId, UUID orderItemId, String currency, UUID correlationId, String description, List<Leg> legs) {
        BigDecimal debits = legs.stream().map(Leg::debit).reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal credits = legs.stream().map(Leg::credit).reduce(BigDecimal.ZERO, BigDecimal::add);
        if (debits.compareTo(credits) != 0) {
            throw new IllegalStateException("Unbalanced ledger movement: debits " + debits + " credits " + credits);
        }
        UUID groupId = UUID.randomUUID();
        Instant now = Instant.now();
        for (Leg leg : legs) {
            repository.save(new LedgerEntry(groupId, now, orderId, orderItemId, leg.account(), leg.debit(), leg.credit(),
                    currency, correlationId, description));
        }
    }

    private record Leg(LedgerAccount account, BigDecimal debit, BigDecimal credit) {
        static Leg debit(LedgerAccount a, BigDecimal v) { return new Leg(a, v, BigDecimal.ZERO); }
        static Leg credit(LedgerAccount a, BigDecimal v) { return new Leg(a, BigDecimal.ZERO, v); }
    }
}
