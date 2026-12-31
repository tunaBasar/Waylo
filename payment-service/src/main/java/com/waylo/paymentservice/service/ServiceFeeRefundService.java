package com.waylo.paymentservice.service;

import com.waylo.paymentservice.domain.PaymentIntent;
import com.waylo.paymentservice.provider.PaymentProvider;
import com.waylo.paymentservice.repository.PaymentIntentRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.List;
import java.util.UUID;

/**
 * FLIGHT-AGENT-CONTRACT.md section 1.4: the flight service fee goes back only when the airline, Waylo or an admin cancels
 * (a customer cancellation keeps it), per cancelled order item. Idempotent per item (a refund ledger row with the item id),
 * and never more than what is still booked for the order.
 */
@Service
public class ServiceFeeRefundService {

    public record ItemFee(UUID orderItemId, BigDecimal amount) { }

    public record Result(UUID orderId, BigDecimal refunded, String currency) { }

    private final LedgerService ledger;
    private final PaymentIntentRepository intents;
    private final PaymentProvider provider;
    private final com.waylo.paymentservice.repository.EscrowItemRepository escrowItems;
    private final com.waylo.paymentservice.repository.ShareItemAllocationRepository allocations;

    public ServiceFeeRefundService(LedgerService ledger, PaymentIntentRepository intents, PaymentProvider provider,
                                   com.waylo.paymentservice.repository.EscrowItemRepository escrowItems,
                                   com.waylo.paymentservice.repository.ShareItemAllocationRepository allocations) {
        this.ledger = ledger;
        this.intents = intents;
        this.provider = provider;
        this.escrowItems = escrowItems;
        this.allocations = allocations;
    }

    /**
     * IYZICO-CONTRACT.md 4.3: the fee is inside the flight item's basket line (3.2), so it goes back as a partial refund on
     * that item's provider ref (split: the first share row of the item), never as a whole-payment refund.
     */
    private String itemRef(UUID orderId, UUID orderItemId) {
        String ref = escrowItems.findByOrderItemId(orderItemId).map(com.waylo.paymentservice.domain.EscrowItem::getProviderItemRef)
                .orElse(null);
        if (ref != null) return ref;
        return allocations.findByOrderIdAndOrderItemId(orderId, orderItemId).stream()
                .map(com.waylo.paymentservice.domain.ShareItemAllocation::getProviderItemRef)
                .filter(r -> r != null && !r.startsWith("ZERO-ITEM-")).findFirst().orElse(null);
    }

    @Transactional
    public Result refund(UUID orderId, List<ItemFee> items) {
        PaymentIntent intent = intents.findByOrderId(orderId)
                .or(() -> intents.findByOrderIdAndShareIdIsNotNull(orderId).stream().findFirst())
                .orElse(null);
        BigDecimal total = BigDecimal.ZERO.setScale(2);
        if (intent == null || items == null) return new Result(orderId, total, intent == null ? null : intent.getCurrency());
        BigDecimal left = ledger.serviceFeeBalance(orderId);
        for (ItemFee i : items) {
            if (i == null || i.orderItemId() == null || i.amount() == null || i.amount().signum() <= 0) continue;
            if (ledger.serviceFeeRefunded(orderId, i.orderItemId())) continue;
            BigDecimal amount = i.amount().min(left).setScale(2, RoundingMode.HALF_EVEN);
            if (amount.signum() <= 0) break;
            if (refundPerPayer(orderId, i.orderItemId(), amount, intent.getCurrency())) {
                left = left.subtract(amount);
                total = total.add(amount);
                continue;
            }
            ZeroPayment.refundItem(provider, new PaymentProvider.RefundRequest(intent.getProviderPaymentId(),
                    itemRef(orderId, i.orderItemId()), amount, intent.getCurrency()));
            ledger.recordServiceFeeRefund(orderId, i.orderItemId(), amount, intent.getCurrency(), intent.getId());
            left = left.subtract(amount);
            total = total.add(amount);
        }
        return new Result(orderId, total, intent.getCurrency());
    }

    /**
     * PERSONA-FIXES-CONTRACT.md 12.21: a split order whose rows of this item carry fee parts gives every payer his part back
     * from his own payment and his own item ref (amount split pro rata over the fee parts, exact when it is the whole fee),
     * one ledger group per payer. False (nothing done) for single payer orders and rows stored before (no fee part).
     */
    private boolean refundPerPayer(UUID orderId, UUID orderItemId, BigDecimal amount, String currency) {
        List<PaymentIntent> funders = SplitShares.funders(intents.findByOrderIdAndShareIdIsNotNull(orderId));
        if (funders.isEmpty()) return false;
        List<com.waylo.paymentservice.domain.ShareItemAllocation> rows = allocations.findByOrderIdAndOrderItemId(orderId, orderItemId)
                .stream().filter(r -> r.getServiceFeeAmount() != null && r.getServiceFeeAmount().signum() > 0)
                .filter(r -> funders.stream().anyMatch(f -> f.getId().equals(r.getPaymentIntentId())))
                .sorted(java.util.Comparator.comparing(r -> r.getPaymentIntentId().toString())).toList();
        if (rows.isEmpty()) return false;
        List<BigDecimal> parts = SplitShares.proRata(amount, rows.stream().map(com.waylo.paymentservice.domain.ShareItemAllocation::getServiceFeeAmount).toList());
        for (int k = 0; k < rows.size(); k++) {
            BigDecimal part = parts.get(k);
            if (part.signum() <= 0) continue;
            var row = rows.get(k);
            PaymentIntent payer = SplitShares.funderOf(row, funders);
            ZeroPayment.refundItem(provider, new PaymentProvider.RefundRequest(payer.getProviderPaymentId(), row.getProviderItemRef(),
                    part, currency));
            ledger.recordServiceFeeRefund(orderId, orderItemId, part, currency, payer.getId());
        }
        return true;
    }
}
