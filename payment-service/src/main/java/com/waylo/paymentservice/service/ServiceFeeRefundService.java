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
            ZeroPayment.refundItem(provider, new PaymentProvider.RefundRequest(intent.getProviderPaymentId(),
                    itemRef(orderId, i.orderItemId()), amount, intent.getCurrency()));
            ledger.recordServiceFeeRefund(orderId, i.orderItemId(), amount, intent.getCurrency(), intent.getId());
            left = left.subtract(amount);
            total = total.add(amount);
        }
        return new Result(orderId, total, intent.getCurrency());
    }
}
