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

    /**
     * IYZICO-CONTRACT.md 4.2: on approval the provider pays the sub-merchant its subMerchantPrice itself ("iyzico aktarımı").
     * DR SUPPLIER_PAYABLE, CR SUPPLIER_PAID; the payout wallet keeps only the rest. Nothing for 0.
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public void recordProviderSettlement(UUID orderId, UUID orderItemId, BigDecimal amount, String currency, UUID correlationId) {
        if (amount == null || amount.signum() <= 0) return;
        write(orderId, orderItemId, currency, correlationId, "iyzico aktarımı", List.of(
                Leg.debit(LedgerAccount.SUPPLIER_PAYABLE, amount),
                Leg.credit(LedgerAccount.SUPPLIER_PAID, amount)));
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
        recordRelease(orderId, orderItemId, charged, supplier, commission, platformCost, BigDecimal.ZERO, currency, correlationId,
                description);
    }

    /**
     * Release with e-ticaret stopajı (IYZICO-CONTRACT.md 9.1, tax point = release): CR WITHHOLDING_TAX_PAYABLE withheld.
     * Balanced: charged + platformCost = supplier + commission + withheld.
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public void recordRelease(UUID orderId, UUID orderItemId, BigDecimal charged, BigDecimal supplier, BigDecimal commission,
                              BigDecimal platformCost, BigDecimal withheld, String currency, UUID correlationId, String description) {
        BigDecimal gross = charged;
        List<Leg> legs = new ArrayList<>();
        legs.add(Leg.debit(LedgerAccount.CUSTOMER_FUNDS_HELD, gross));
        if (platformCost != null && platformCost.signum() > 0) legs.add(Leg.debit(LedgerAccount.PLATFORM_DISCOUNT_COST, platformCost));
        legs.add(Leg.credit(LedgerAccount.SUPPLIER_PAYABLE, supplier));
        if (withheld != null && withheld.signum() > 0) legs.add(Leg.credit(LedgerAccount.WITHHOLDING_TAX_PAYABLE, withheld));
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

    /**
     * IYZICO-CONTRACT.md 9.1: a released item refunded in its release month gives the withheld tax back toward the refund.
     * DR WITHHOLDING_TAX_PAYABLE, CR CUSTOMER_REFUND. A later month is never corrected (the caller decides).
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public void recordWithholdingReversal(UUID orderId, UUID orderItemId, BigDecimal withheld, String currency, UUID correlationId) {
        if (withheld == null || withheld.signum() <= 0) return;
        write(orderId, orderItemId, currency, correlationId, "stopaj ters kaydı (aynı ay iade)", List.of(
                Leg.debit(LedgerAccount.WITHHOLDING_TAX_PAYABLE, withheld),
                Leg.credit(LedgerAccount.CUSTOMER_REFUND, withheld)));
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

    /**
     * D145 follow-up: a share of an open split was captured: DR CUSTOMER_PAYMENT, CR SPLIT_SHARE_PENDING, order level,
     * correlation = the share intent (the idempotency key: written once per intent, also when a repair calls it again).
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public void recordSharePending(UUID orderId, BigDecimal amount, String currency, UUID intentId) {
        if (amount == null || amount.signum() <= 0 || sharePendingBooked(orderId, intentId)) return;
        write(orderId, null, currency, intentId, "Bölüşmede bekleyen pay", List.of(
                Leg.debit(LedgerAccount.CUSTOMER_PAYMENT, amount),
                Leg.credit(LedgerAccount.SPLIT_SHARE_PENDING, amount)));
    }

    /**
     * The split is funded: the share's pending money moves on (DR SPLIT_SHARE_PENDING, CR CUSTOMER_PAYMENT), then the
     * escrow capture books it as today (DR CUSTOMER_PAYMENT, CR CUSTOMER_FUNDS_HELD). A share captured before this
     * booking existed gets its pending entry first, so the account never goes negative. Once per intent.
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public void recordSharePendingFunded(UUID orderId, BigDecimal amount, String currency, UUID intentId) {
        recordSharePending(orderId, amount, currency, intentId);
        BigDecimal left = sharePendingLeft(orderId, intentId);
        if (left.signum() <= 0) return;
        write(orderId, null, currency, intentId, "Bölüşme tamamlandı, emanete geçti", List.of(
                Leg.debit(LedgerAccount.SPLIT_SHARE_PENDING, left),
                Leg.credit(LedgerAccount.CUSTOMER_PAYMENT, left)));
    }

    /** The split ended unfunded (declined, expired, cancelled): the share goes back. DR SPLIT_SHARE_PENDING, CR CUSTOMER_REFUND. */
    @Transactional(propagation = Propagation.MANDATORY)
    public void recordSharePendingRefund(UUID orderId, BigDecimal amount, String currency, UUID intentId) {
        recordSharePending(orderId, amount, currency, intentId);
        BigDecimal left = sharePendingLeft(orderId, intentId);
        if (left.signum() <= 0) return;
        write(orderId, null, currency, intentId, "Bölüşme bitti, pay iade edildi", List.of(
                Leg.debit(LedgerAccount.SPLIT_SHARE_PENDING, left),
                Leg.credit(LedgerAccount.CUSTOMER_REFUND, left)));
    }

    private boolean sharePendingBooked(UUID orderId, UUID intentId) {
        return repository.findByOrderIdOrderByOccurredAtAscEntryIdAsc(orderId).stream()
                .anyMatch(e -> e.getAccount() == LedgerAccount.SPLIT_SHARE_PENDING && intentId.equals(e.getCorrelationId())
                        && e.getCreditAmount() != null && e.getCreditAmount().signum() > 0);
    }

    /** What is still pending of this share intent (credits - debits on SPLIT_SHARE_PENDING). */
    @Transactional(readOnly = true)
    public BigDecimal sharePendingLeft(UUID orderId, UUID intentId) {
        return repository.findByOrderIdOrderByOccurredAtAscEntryIdAsc(orderId).stream()
                .filter(e -> e.getAccount() == LedgerAccount.SPLIT_SHARE_PENDING && intentId.equals(e.getCorrelationId()))
                .map(e -> nz(e.getCreditAmount()).subtract(nz(e.getDebitAmount()))).reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    private static BigDecimal nz(BigDecimal v) { return v == null ? BigDecimal.ZERO : v; }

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

    /**
     * DUFFEL-ADAPTER-CONTRACT.md 4: a ticketed DUFFEL item leaves escrow in one step, its TRY value is owed to the paid
     * supplier. DR CUSTOMER_FUNDS_HELD, CR SUPPLIER_SETTLEMENT. No commission, no partner payout row.
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public void recordSupplierSettlement(UUID orderId, UUID orderItemId, BigDecimal charged, String currency, UUID correlationId) {
        write(orderId, orderItemId, currency, correlationId, "settled to paid supplier (ticketed)", List.of(
                Leg.debit(LedgerAccount.CUSTOMER_FUNDS_HELD, charged),
                Leg.credit(LedgerAccount.SUPPLIER_SETTLEMENT, charged)));
    }

    /**
     * SEAT-MAP-CONTRACT.md 6.3: a ticketed DUFFEL item whose seat the airline refused. DR CUSTOMER_FUNDS_HELD charged,
     * CR CUSTOMER_REFUND refund, CR SUPPLIER_SETTLEMENT charged - refund (one balanced entry).
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public void recordSupplierSettlementWithRefund(UUID orderId, UUID orderItemId, BigDecimal charged, BigDecimal refund,
                                                   String currency, UUID correlationId) {
        if (refund == null || refund.signum() <= 0) {
            recordSupplierSettlement(orderId, orderItemId, charged, currency, correlationId);
            return;
        }
        BigDecimal settled = charged.subtract(refund);
        List<Leg> legs = new java.util.ArrayList<>();
        legs.add(Leg.debit(LedgerAccount.CUSTOMER_FUNDS_HELD, charged));
        legs.add(Leg.credit(LedgerAccount.CUSTOMER_REFUND, refund));
        if (settled.signum() > 0) legs.add(Leg.credit(LedgerAccount.SUPPLIER_SETTLEMENT, settled));
        write(orderId, orderItemId, currency, correlationId,
                "settled to paid supplier (ticketed), refused seat refunded to customer", legs);
    }

    /** Customer refund of a cancelled DUFFEL ticket: DR SUPPLIER_SETTLEMENT, CR CUSTOMER_REFUND. */
    @Transactional(propagation = Propagation.MANDATORY)
    public void recordSupplierSettlementRefund(UUID orderId, UUID orderItemId, BigDecimal amount, String currency, UUID correlationId) {
        write(orderId, orderItemId, currency, correlationId, "refund to customer (airline cancellation quote)", List.of(
                Leg.debit(LedgerAccount.SUPPLIER_SETTLEMENT, amount),
                Leg.credit(LedgerAccount.CUSTOMER_REFUND, amount)));
    }

    /** True when the settlement of this item was already refunded to the customer (per item idempotency). */
    @Transactional(readOnly = true)
    public boolean supplierSettlementRefunded(UUID orderId, UUID orderItemId) {
        return repository.findByOrderIdOrderByOccurredAtAscEntryIdAsc(orderId).stream()
                .anyMatch(e -> e.getAccount() == LedgerAccount.SUPPLIER_SETTLEMENT && orderItemId.equals(e.getOrderItemId())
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

    /**
     * BUS-COMPLIANCE 10.2: an item paid with an open-ticket coupon was released. The coupon's liability (on its source order)
     * covers the discount the platform gave; a bigger coupon's remainder is lost to the customer (one coupon per purchase)
     * and becomes income. DR OPEN_TICKET_LIABILITY couponAmount, CR PLATFORM_DISCOUNT_COST discount, CR OPEN_TICKET_INCOME
     * rest. Booked on the source order so its liability balance tells what is still owed. Idempotent per used item.
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public void recordOpenTicketUse(UUID sourceOrderId, UUID usedOrderItemId, BigDecimal discount, BigDecimal couponAmount,
                                    String currency, UUID correlationId) {
        if (repository.findByOrderIdOrderByOccurredAtAscEntryIdAsc(sourceOrderId).stream()
                .anyMatch(e -> usedOrderItemId.equals(e.getOrderItemId()) && e.getAccount() == LedgerAccount.OPEN_TICKET_LIABILITY)) return;
        BigDecimal owed = openTicketLiability(sourceOrderId);
        BigDecimal coupon = couponAmount == null ? discount : couponAmount;
        BigDecimal clear = coupon.min(owed);
        if (clear.signum() <= 0) return;
        BigDecimal cost = discount.min(clear);
        write(sourceOrderId, usedOrderItemId, currency, correlationId, "open ticket used", List.of(
                Leg.debit(LedgerAccount.OPEN_TICKET_LIABILITY, clear),
                Leg.credit(LedgerAccount.PLATFORM_DISCOUNT_COST, cost),
                Leg.credit(LedgerAccount.OPEN_TICKET_INCOME, clear.subtract(cost))));
    }

    /** BUS-COMPLIANCE 10.2: an unused coupon expired; what is still owed becomes income. Idempotent (0 owed = nothing). */
    @Transactional(propagation = Propagation.MANDATORY)
    public BigDecimal recordOpenTicketExpiry(UUID sourceOrderId, String currency, UUID correlationId) {
        BigDecimal owed = openTicketLiability(sourceOrderId);
        if (owed.signum() <= 0) return BigDecimal.ZERO.setScale(2);
        write(sourceOrderId, null, currency, correlationId, "open ticket expired", List.of(
                Leg.debit(LedgerAccount.OPEN_TICKET_LIABILITY, owed),
                Leg.credit(LedgerAccount.OPEN_TICKET_INCOME, owed)));
        return owed;
    }

    /** What the platform still owes for the coupon issued from this order (credits minus debits of OPEN_TICKET_LIABILITY). */
    @Transactional(readOnly = true)
    public BigDecimal openTicketLiability(UUID sourceOrderId) {
        return repository.findByOrderIdOrderByOccurredAtAscEntryIdAsc(sourceOrderId).stream()
                .filter(e -> e.getAccount() == LedgerAccount.OPEN_TICKET_LIABILITY)
                .map(e -> e.getCreditAmount().subtract(e.getDebitAmount()))
                .reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    private void write(UUID orderId, UUID orderItemId, String currency, UUID correlationId, String description, List<Leg> legs) {
        // BUS-COMPLIANCE 10.2: a zero-amount order (fully paid by a coupon) has 0 legs; a leg of 0 is never written
        legs = legs.stream().filter(l -> l.debit().signum() != 0 || l.credit().signum() != 0).toList();
        if (legs.isEmpty()) return;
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
