package com.waylo.paymentservice.service;

import com.waylo.paymentservice.domain.EscrowItem;
import com.waylo.paymentservice.domain.EscrowStatus;
import com.waylo.paymentservice.domain.PaymentIntent;
import com.waylo.paymentservice.domain.PaymentIntentStatus;
import com.waylo.paymentservice.domain.ShareItemAllocation;
import com.waylo.paymentservice.provider.PaymentProvider;
import com.waylo.paymentservice.repository.ShareItemAllocationRepository;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

/**
 * Split bill money math (SPLIT-BILL-CONTRACT.md section 3). Pure helpers shared by capture, escrow refund and reconciliation,
 * so funding and refunds always allocate the same way: pro rata to the captured share amounts, every part rounded down to
 * kuruş, the rounding remainder to the largest share (first one on a tie, in {@link #funders} order).
 */
final class SplitShares {

    private SplitShares() {}

    /** True when the share intent took money from its payer (captured), whatever happened to it later. */
    static boolean captured(PaymentIntent p) {
        return p.getProviderPaymentId() != null && switch (p.getStatus()) {
            case AUTHORIZED, PARTIALLY_RELEASED, RELEASED, REFUNDED, PARTIALLY_REFUNDED -> true;
            // IYZICO-CONTRACT.md 3.3: the provider took the money and is still reviewing it
            case PROCESSING -> true;
            case REQUIRES_PAYMENT, FAILED, CANCELLED -> false;
        };
    }

    /** The captured share intents that fund the order's escrow, in a deterministic order (by id). */
    static List<PaymentIntent> funders(List<PaymentIntent> shareIntents) {
        return shareIntents.stream().filter(SplitShares::captured)
                .sorted(Comparator.comparing(p -> p.getId().toString())).toList();
    }

    /** Sum of the funders' amounts. */
    static BigDecimal total(List<PaymentIntent> funders) {
        return funders.stream().map(PaymentIntent::getAmount).reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    /** The intent the escrow items point at: the largest share (first on a tie). */
    static PaymentIntent anchor(List<PaymentIntent> funders) {
        PaymentIntent best = funders.get(0);
        for (PaymentIntent p : funders) if (p.getAmount().compareTo(best.getAmount()) > 0) best = p;
        return best;
    }

    /**
     * Splits {@code amount} pro rata to {@code weights}: each part rounded down to 2 decimals, the remainder added to the part
     * of the largest weight (first on a tie). Parts sum exactly to {@code amount}.
     */
    static List<BigDecimal> proRata(BigDecimal amount, List<BigDecimal> weights) {
        BigDecimal sum = weights.stream().reduce(BigDecimal.ZERO, BigDecimal::add);
        if (weights.isEmpty() || sum.signum() <= 0) throw new IllegalArgumentException("weights must be positive");
        List<BigDecimal> parts = new ArrayList<>();
        int largest = 0;
        BigDecimal allocated = BigDecimal.ZERO;
        for (int i = 0; i < weights.size(); i++) {
            BigDecimal part = amount.multiply(weights.get(i)).divide(sum, 2, RoundingMode.DOWN);
            parts.add(part);
            allocated = allocated.add(part);
            if (weights.get(i).compareTo(weights.get(largest)) > 0) largest = i;
        }
        parts.set(largest, parts.get(largest).add(amount.subtract(allocated)));
        return parts;
    }

    /** Pro rata parts of {@code amount} per funder (same order as {@code funders}). */
    static List<BigDecimal> partsOf(BigDecimal amount, List<PaymentIntent> funders) {
        return proRata(amount, funders.stream().map(PaymentIntent::getAmount).toList());
    }

    /**
     * Refunds a HELD escrow item of a split order: the charged amount goes back to every funding intent pro rata, one provider
     * refund and one ledger refund group per intent (correlation = that intent). The caller sets the item status.
     */
    static void refundItem(EscrowItem item, List<PaymentIntent> funders, PaymentProvider provider, LedgerService ledger,
                           String description) {
        List<BigDecimal> parts = partsOf(item.getChargedAmount(), funders);
        for (int i = 0; i < funders.size(); i++) {
            BigDecimal part = parts.get(i);
            if (part.signum() <= 0) continue;
            PaymentIntent payer = funders.get(i);
            ZeroPayment.refundItem(provider, new PaymentProvider.RefundRequest(payer.getProviderPaymentId(), item.getProviderItemRef(),
                    part, item.getCurrency()));
            ledger.recordRefund(item.getOrderId(), item.getOrderItemId(), part, item.getCurrency(), payer.getId(), description);
        }
    }

    /**
     * PERSONA-FIXES-CONTRACT.md 12.14: when every escrow item of the order is covered by allocation rows of the funders,
     * each funder's status is derived from its own rows (a payer whose money did not go back is never "partly refunded").
     * Otherwise (legacy pro rata path, every payer takes part in every refund) the order's status, as before.
     */
    static void applyStatus(List<PaymentIntent> funders, List<EscrowItem> items, ShareItemAllocationRepository repository) {
        PaymentIntentStatus derived = EscrowService.deriveStatus(items.stream().map(EscrowItem::getStatus).toList());
        boolean rowsComplete = !items.isEmpty() && items.stream().allMatch(e -> {
            List<ShareItemAllocation> rows = repository.findByOrderIdAndOrderItemId(e.getOrderId(), e.getOrderItemId());
            boolean ofFunders = rows.stream().allMatch(r -> funders.stream().anyMatch(f -> f.getId().equals(r.getPaymentIntentId())));
            boolean sameState = rows.stream().allMatch(r -> (r.getStatus() == EscrowStatus.HELD) == (e.getStatus() == EscrowStatus.HELD));
            BigDecimal sum = rows.stream().map(ShareItemAllocation::getAmount).reduce(BigDecimal.ZERO, BigDecimal::add);
            return !rows.isEmpty() && ofFunders && sameState && sum.compareTo(e.getChargedAmount()) == 0;
        });
        for (PaymentIntent p : funders) {
            List<EscrowStatus> own = rowsComplete
                    ? repository.findByPaymentIntentId(p.getId()).stream().map(ShareItemAllocation::getStatus).toList() : List.of();
            p.setStatus(own.isEmpty() ? derived : EscrowService.deriveStatus(own));
        }
    }

    // ---- SPLIT-BILL-CONTRACT.md section 7: per share allocation rows ----

    /**
     * PERSONA-FIXES-CONTRACT.md 12.21: a split order whose rows of this item carry fee parts gives every payer his part of
     * {@code amount} back from his own payment and his own item ref (pro rata over the fee parts, exact for the whole fee),
     * one ledger group per payer. False (nothing done) without funders or without rows with a fee part (older rows).
     */
    static boolean refundFeePerPayer(java.util.UUID orderId, java.util.UUID orderItemId, BigDecimal amount, String currency,
                                     List<PaymentIntent> funders, ShareItemAllocationRepository repository,
                                     PaymentProvider provider, LedgerService ledger) {
        if (funders.isEmpty()) return false;
        List<ShareItemAllocation> rows = repository.findByOrderIdAndOrderItemId(orderId, orderItemId).stream()
                .filter(r -> r.getServiceFeeAmount() != null && r.getServiceFeeAmount().signum() > 0)
                .filter(r -> funders.stream().anyMatch(f -> f.getId().equals(r.getPaymentIntentId())))
                .sorted(Comparator.comparing(r -> r.getPaymentIntentId().toString())).toList();
        if (rows.isEmpty()) return false;
        List<BigDecimal> parts = proRata(amount, rows.stream().map(ShareItemAllocation::getServiceFeeAmount).toList());
        for (int k = 0; k < rows.size(); k++) {
            BigDecimal part = parts.get(k);
            if (part.signum() <= 0) continue;
            ShareItemAllocation row = rows.get(k);
            PaymentIntent payer = funderOf(row, funders);
            ZeroPayment.refundItem(provider, new PaymentProvider.RefundRequest(payer.getProviderPaymentId(), row.getProviderItemRef(),
                    part, currency));
            ledger.recordServiceFeeRefund(orderId, orderItemId, part, currency, payer.getId());
        }
        return true;
    }

    /**
     * PERSONA-FIXES-CONTRACT.md 12.21: a ticketed DUFFEL item of a split order settled per allocation row (each share payment
     * on its own item ref, ledger per intent); refused seats refunded pro rata to the rows. False (nothing done) without
     * complete HELD rows. The caller saves the item.
     */
    static boolean settleToPaidSupplier(EscrowItem item, BigDecimal seatAmount, List<PaymentIntent> funders,
                                        ShareItemAllocationRepository repository, PaymentProvider provider, LedgerService ledger) {
        List<ShareItemAllocation> rows = rowsCovering(
                repository.findByOrderIdAndOrderItemId(item.getOrderId(), item.getOrderItemId()), item.getChargedAmount(), funders);
        if (rows.isEmpty()) return false;
        BigDecimal refund = EscrowService.seatRefund(item, seatAmount);
        List<BigDecimal> refunds = refund.signum() > 0
                ? proRata(refund, rows.stream().map(ShareItemAllocation::getAmount).toList())
                : rows.stream().map(r -> BigDecimal.ZERO.setScale(2)).toList();
        for (int k = 0; k < rows.size(); k++) {
            ShareItemAllocation row = rows.get(k);
            PaymentIntent payer = funderOf(row, funders);
            BigDecimal part = refunds.get(k);
            if (part.signum() > 0) {
                ZeroPayment.refundItem(provider, new PaymentProvider.RefundRequest(payer.getProviderPaymentId(),
                        row.getProviderItemRef(), part, item.getCurrency()));
                ledger.recordSupplierSettlementWithRefund(item.getOrderId(), item.getOrderItemId(), row.getAmount(), part,
                        item.getCurrency(), payer.getId());
            } else {
                ledger.recordSupplierSettlement(item.getOrderId(), item.getOrderItemId(), row.getAmount(), item.getCurrency(),
                        payer.getId());
            }
            ZeroPayment.releaseItem(provider, new PaymentProvider.ReleaseRequest(payer.getProviderPaymentId(), row.getProviderItemRef(),
                    "WAYLO-PLATFORM", BigDecimal.ZERO.setScale(2), row.getAmount().subtract(part), item.getCurrency()));
        }
        markRows(rows, EscrowStatus.RELEASED, Instant.now(), repository);
        item.setSeatRefundAmount(refund);
        item.setStatus(EscrowStatus.RELEASED);
        item.setSettlementReason("TICKETING");
        item.setReleasedAt(Instant.now());
        return true;
    }

    /**
     * PERSONA-FIXES-CONTRACT.md 12.11: who gets the charged amount of {@code item} back, per payer (user id, in funder order,
     * two shares of one payer added up, zero parts left out). From the item's allocation rows when they belong to the funders
     * and cover the item (whatever their status, so preview and answer agree), else pro rata like {@link #refundItem}.
     */
    static List<com.waylo.paymentservice.dto.CancellationDtos.PayerRefund> payerRefunds(EscrowItem item, List<PaymentIntent> funders,
                                                                                         ShareItemAllocationRepository repository) {
        if (funders.isEmpty()) return List.of();
        BigDecimal charged = item.getChargedAmount();
        List<ShareItemAllocation> rows = repository.findByOrderIdAndOrderItemId(item.getOrderId(), item.getOrderItemId());
        boolean ofFunders = rows.stream().allMatch(r -> funders.stream().anyMatch(f -> f.getId().equals(r.getPaymentIntentId())));
        BigDecimal sum = rows.stream().map(ShareItemAllocation::getAmount).reduce(BigDecimal.ZERO, BigDecimal::add);
        java.util.LinkedHashMap<java.util.UUID, BigDecimal> byPayer = new java.util.LinkedHashMap<>();
        if (!rows.isEmpty() && ofFunders && sum.compareTo(charged) == 0) {
            for (PaymentIntent f : funders) {
                BigDecimal part = rows.stream().filter(r -> r.getPaymentIntentId().equals(f.getId()))
                        .map(ShareItemAllocation::getAmount).reduce(BigDecimal.ZERO, BigDecimal::add);
                byPayer.merge(f.getCustomerId(), part, BigDecimal::add);
            }
        } else {
            List<BigDecimal> parts = partsOf(charged, funders);
            for (int i = 0; i < funders.size(); i++) byPayer.merge(funders.get(i).getCustomerId(), parts.get(i), BigDecimal::add);
        }
        return byPayer.entrySet().stream().filter(e -> e.getValue().signum() > 0)
                .map(e -> new com.waylo.paymentservice.dto.CancellationDtos.PayerRefund(e.getKey(), e.getValue().setScale(2))).toList();
    }

    /**
     * The HELD allocation rows of one order item when they are complete: every row belongs to a funder and together they
     * cover exactly {@code itemAmount}. Sorted by intent id. Empty otherwise (legacy share intents without offset, or a mix):
     * the caller then keeps the pro rata path.
     */
    static List<ShareItemAllocation> rowsCovering(List<ShareItemAllocation> rows, BigDecimal itemAmount, List<PaymentIntent> funders) {
        List<ShareItemAllocation> held = rows.stream().filter(r -> r.getStatus() == EscrowStatus.HELD)
                .sorted(Comparator.comparing(r -> r.getPaymentIntentId().toString())).toList();
        if (held.isEmpty()) return List.of();
        boolean allFunders = held.stream().allMatch(r -> funders.stream().anyMatch(f -> f.getId().equals(r.getPaymentIntentId())));
        BigDecimal sum = held.stream().map(ShareItemAllocation::getAmount).reduce(BigDecimal.ZERO, BigDecimal::add);
        return allFunders && sum.compareTo(itemAmount) == 0 ? held : List.of();
    }

    static PaymentIntent funderOf(ShareItemAllocation row, List<PaymentIntent> funders) {
        return funders.stream().filter(f -> f.getId().equals(row.getPaymentIntentId())).findFirst()
                .orElseThrow(() -> new IllegalStateException("Allocation " + row.getId() + " has no captured intent"));
    }

    /** Sets the status (and settled_at) of every HELD row; settled rows are left alone. */
    static void markRows(List<ShareItemAllocation> rows, EscrowStatus status, Instant now, ShareItemAllocationRepository repository) {
        for (ShareItemAllocation r : rows) {
            if (r.getStatus() != EscrowStatus.HELD) continue;
            r.setStatus(status);
            r.setSettledAt(now);
            repository.save(r);
        }
    }

    /**
     * Refunds a HELD escrow item of a split order. With complete allocation rows (7.2): one provider refund per row (its
     * intent's payment, its item ref, its amount) and one ledger refund group per row (correlation = its intent), rows
     * REFUNDED. Without: the legacy pro rata {@link #refundItem(EscrowItem, List, PaymentProvider, LedgerService, String)}.
     */
    static void refundItem(EscrowItem item, List<PaymentIntent> funders, ShareItemAllocationRepository repository,
                           PaymentProvider provider, LedgerService ledger, String description) {
        List<ShareItemAllocation> rows = rowsCovering(
                repository.findByOrderIdAndOrderItemId(item.getOrderId(), item.getOrderItemId()), item.getChargedAmount(), funders);
        if (rows.isEmpty()) {
            refundItem(item, funders, provider, ledger, description);
            return;
        }
        for (ShareItemAllocation row : rows) {
            PaymentIntent payer = funderOf(row, funders);
            ZeroPayment.refundItem(provider, new PaymentProvider.RefundRequest(payer.getProviderPaymentId(), row.getProviderItemRef(),
                    row.getAmount(), item.getCurrency()));
            ledger.recordRefund(item.getOrderId(), item.getOrderItemId(), row.getAmount(), item.getCurrency(), payer.getId(), description);
        }
        markRows(rows, EscrowStatus.REFUNDED, Instant.now(), repository);
    }
}
