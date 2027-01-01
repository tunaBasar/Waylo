package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.client.FlightHoldClient;
import com.waylo.packagebookingservice.client.PaymentEscrowClient;
import com.waylo.packagebookingservice.domain.Order;
import com.waylo.packagebookingservice.domain.OrderItem;
import com.waylo.packagebookingservice.domain.OrderItemVertical;
import com.waylo.packagebookingservice.domain.OrderStatus;
import com.waylo.packagebookingservice.dto.CancelQuoteResponse;
import com.waylo.packagebookingservice.event.OrderCancelledEvent;
import com.waylo.packagebookingservice.event.OrderEventPublisher;
import com.waylo.packagebookingservice.exception.AccessDeniedException;
import com.waylo.packagebookingservice.exception.AuthenticationRequiredException;
import com.waylo.packagebookingservice.exception.ResourceNotFoundException;
import com.waylo.packagebookingservice.exception.SplitException;
import com.waylo.packagebookingservice.repository.OrderItemRepository;
import com.waylo.packagebookingservice.repository.OrderRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

/**
 * Two-step customer cancel of a ticketed DUFFEL flight item (DUFFEL-ADAPTER-CONTRACT.md 3.5): the customer sees the airline's
 * refund before agreeing, then confirms exactly that quote. The service fee is not refunded (D81). INTERNAL items keep the
 * order cancel of CANCELLATION-CONTRACT.md.
 */
@Service
public class DuffelItemCancelService {

    static final String AIRLINE_CREDITS = "airline_credits";
    static final String AIRLINE_CREDITS_TEXT = "İade, havayolu kredisi olarak verilir; kod e-postayla gönderilir.";
    static final String NOT_AVAILABLE_TEXT = "Bu bilet çevrim içi iptal edilemiyor. Destek talebi açabilirsiniz.";

    private final OrderRepository orders;
    private final OrderItemRepository items;
    private final FlightHoldClient flightHoldClient;
    private final PaymentEscrowClient escrowClient;
    private final OrderEventPublisher events;
    private final TransactionTemplate tx;

    public DuffelItemCancelService(OrderRepository orders, OrderItemRepository items, FlightHoldClient flightHoldClient,
                                   PaymentEscrowClient escrowClient, OrderEventPublisher events,
                                   PlatformTransactionManager txManager) {
        this.orders = orders;
        this.items = items;
        this.flightHoldClient = flightHoldClient;
        this.escrowClient = escrowClient;
        this.events = events;
        this.tx = new TransactionTemplate(txManager);
    }

    public CancelQuoteResponse quote(UUID userId, UUID orderId, UUID itemId) {
        OrderItem item = cancellableItem(userId, orderId, itemId);
        return toResponse(flightHoldClient.refundQuote(item.getFulfillmentRef()).data());
    }

    /**
     * Confirms the quote; 409 REFUND_QUOTE_EXPIRED (from the seat service) when it expired or was replaced. Idempotent.
     * The remote calls run outside a transaction; the item/order update and the outbox event commit together (the outbox
     * writer is MANDATORY).
     */
    public CancelQuoteResponse cancel(UUID userId, UUID orderId, UUID itemId, String quoteId) {
        OrderItem checked = item(userId, orderId, itemId);
        if (!"REFUND".equals(checked.getCancelOutcome())) requireCancellable(checked, orders.findById(orderId).orElseThrow());
        FlightHoldClient.RefundQuoteDto q = flightHoldClient.confirmRefund(checked.getFulfillmentRef(), quoteId).data();
        BigDecimal refund = q.customerRefundAmount() == null ? BigDecimal.ZERO.setScale(2) : q.customerRefundAmount();
        if (refund.signum() > 0) {
            escrowClient.settledRefund(checked.getId(), new PaymentEscrowClient.SettledRefund(refund)); // idempotent per item
        }
        tx.executeWithoutResult(s -> {
            OrderItem item = items.findById(itemId).orElseThrow();
            boolean first = item.getCancelOutcome() == null;
            item.setCancelOutcome("REFUND");
            item.setRefundAmount(refund);
            CancelFacts.mark(item, CancelFacts.CUSTOMER, null); // D139
            items.saveAndFlush(item);
            Order order = orders.findById(orderId).orElseThrow();
            List<OrderItem> all = items.findByOrderId(orderId);
            boolean last = all.stream().allMatch(i -> i.getCancelOutcome() != null);
            if (last && order.getStatus() != OrderStatus.CANCELLED) {
                order.setStatus(OrderStatus.CANCELLED);
                orders.saveAndFlush(order);
            }
            if (first) {
                // D105: the cancelled flight item rides along so the mail can name it; itemCancel = the order stays active
                OrderCancelledEvent e = new OrderCancelledEvent(order.getId(), order.getCustomerId(), true, order.getCurrency(), refund,
                        List.of(OrderServiceImpl.eventItem(item)));
                e.setItemCancel(!last);
                if (AIRLINE_CREDITS.equals(q.refundTo())) e.setCancelReason(AIRLINE_CREDITS_TEXT);
                events.publishOrderCancelled(e);
            }
        });
        return toResponse(q);
    }

    private OrderItem cancellableItem(UUID userId, UUID orderId, UUID itemId) {
        OrderItem item = item(userId, orderId, itemId);
        requireCancellable(item, orders.findById(orderId).orElseThrow());
        return item;
    }

    private OrderItem item(UUID userId, UUID orderId, UUID itemId) {
        if (userId == null) throw new AuthenticationRequiredException("Authentication required");
        Order order = orders.findById(orderId).orElseThrow(() -> new ResourceNotFoundException("Order", "id", orderId));
        if (!order.getCustomerId().equals(userId)) {
            throw new AccessDeniedException("Order does not belong to the authenticated customer");
        }
        OrderItem item = items.findById(itemId).filter(i -> orderId.equals(i.getOrderId()))
                .orElseThrow(() -> new ResourceNotFoundException("OrderItem", "id", itemId));
        if (item.getVertical() != OrderItemVertical.FLIGHT || !OrderServiceImpl.DUFFEL.equals(item.getSupplier())
                || item.getFulfillmentRef() == null) {
            throw new SplitException(409, "CANCEL_NOT_AVAILABLE", NOT_AVAILABLE_TEXT);
        }
        return item;
    }

    private static void requireCancellable(OrderItem item, Order order) {
        if (order.getStatus() != OrderStatus.CONFIRMED || item.getCancelOutcome() != null) {
            throw new SplitException(409, "CANCEL_NOT_AVAILABLE", NOT_AVAILABLE_TEXT);
        }
    }

    static CancelQuoteResponse toResponse(FlightHoldClient.RefundQuoteDto q) {
        return new CancelQuoteResponse(q.quoteId(), q.customerRefundAmount(), q.refundTo(), q.expiresAt(),
                q.supplierRecoverableAmount(), q.supplierCurrency(), AIRLINE_CREDITS.equals(q.refundTo()) ? AIRLINE_CREDITS_TEXT : null);
    }
}
