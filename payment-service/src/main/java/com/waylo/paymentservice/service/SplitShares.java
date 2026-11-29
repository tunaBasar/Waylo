package com.waylo.paymentservice.service;

import com.waylo.paymentservice.domain.EscrowItem;
import com.waylo.paymentservice.domain.PaymentIntent;
import com.waylo.paymentservice.domain.PaymentIntentStatus;
import com.waylo.paymentservice.provider.PaymentProvider;

import java.math.BigDecimal;
import java.math.RoundingMode;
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
            provider.refundItem(new PaymentProvider.RefundRequest(payer.getProviderPaymentId(), item.getProviderItemRef(),
                    part, item.getCurrency()));
            ledger.recordRefund(item.getOrderId(), item.getOrderItemId(), part, item.getCurrency(), payer.getId(), description);
        }
    }

    /** Sets every funder's status from the escrow items of the order (they share the items). */
    static void applyStatus(List<PaymentIntent> funders, PaymentIntentStatus derived) {
        for (PaymentIntent p : funders) p.setStatus(derived);
    }
}
