package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.client.PaymentEscrowClient;
import com.waylo.packagebookingservice.client.PaymentServiceFeeClient;
import com.waylo.packagebookingservice.domain.Order;
import com.waylo.packagebookingservice.domain.OrderItem;
import com.waylo.packagebookingservice.event.OrderEventPublisher;
import com.waylo.packagebookingservice.event.OrderItemRedeemedEvent;
import com.waylo.packagebookingservice.repository.OrderItemRepository;
import com.waylo.packagebookingservice.repository.OrderRepository;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

/** fox 08.12: late DUFFEL ticketing outcome, no voucher, loyalty earn 24 h after departure. */
class DuffelTicketingTest {

    // ---------- late outcome ----------

    OrderService orderService = mock(OrderService.class);
    PaymentEscrowClient escrow = mock(PaymentEscrowClient.class);
    PaymentServiceFeeClient fees = mock(PaymentServiceFeeClient.class);
    FlightTicketingService ticketing = new FlightTicketingService(orderService, escrow, fees);
    UUID hold = UUID.randomUUID();
    UUID orderId = UUID.randomUUID();
    UUID itemId = UUID.randomUUID();

    @Test
    void ticketedLateSettlesEscrowInOneStep() {
        when(orderService.ticketingOutcome(hold, "CONFIRMED", "RZPNX8", "125", "Duffel Airways", null))
                .thenReturn(new OrderService.TicketingResult(orderId, itemId, true, null));
        ticketing.report(hold, "CONFIRMED", "RZPNX8", "125", "Duffel Airways", null);
        verify(escrow).settleTicketed(itemId);
        verifyNoInteractions(fees);
    }

    @Test
    void ticketedLateWithRefusedSeatSettlesWithTheSeatRefund() {
        BigDecimal seat = new BigDecimal("1276.17");
        when(orderService.ticketingOutcome(hold, "CONFIRMED", "SEAT13", "125", "Duffel Airways", null, seat))
                .thenReturn(new OrderService.TicketingResult(orderId, itemId, true, null, seat));
        ticketing.report(hold, "CONFIRMED", "SEAT13", "125", "Duffel Airways", null, seat);
        verify(escrow).settleTicketed(eq(itemId), argThat(b -> b.refundAmount().compareTo(seat) == 0));
        verify(escrow, never()).settleTicketed(itemId);
    }

    @Test
    void failedLateRefundsTheServiceFeeToo() {
        when(orderService.ticketingOutcome(hold, "FAILED", null, null, null, "SUPPLIER_UNAVAILABLE"))
                .thenReturn(new OrderService.TicketingResult(orderId, itemId, false,
                        new OrderService.CarrierFee(itemId, new BigDecimal("150.00"))));
        ticketing.report(hold, "FAILED", null, null, null, "SUPPLIER_UNAVAILABLE");
        verify(fees).refund(eq(orderId), argThat(r -> r.items().size() == 1
                && r.items().get(0).amount().compareTo(new BigDecimal("150.00")) == 0));
        verify(escrow, never()).settleTicketed(any());
    }

    @Test
    void unknownHoldDoesNothing() {
        when(orderService.ticketingOutcome(any(), any(), any(), any(), any(), any()))
                .thenReturn(new OrderService.TicketingResult(null, null, false, null));
        ticketing.report(hold, "CONFIRMED", "X", "1", "A", null);
        verifyNoInteractions(escrow, fees);
    }

    @Test
    void pendingTextIsTheAgreedTurkishSentence() {
        assertEquals("Biletiniz kesiliyor. Birkaç dakika içinde e-postayla bildireceğiz.", OrderServiceImpl.TICKETING_PENDING_TEXT);
    }

    // ---------- loyalty earn 24 h after departure ----------

    @Test
    void earnEventOnceOnNetWithoutServiceFee() {
        OrderItemRepository items = mock(OrderItemRepository.class);
        OrderRepository orders = mock(OrderRepository.class);
        OrderEventPublisher events = mock(OrderEventPublisher.class);
        Instant now = Instant.parse("2026-12-24T10:05:00Z");
        DuffelEarnJob job = new DuffelEarnJob(items, orders, events, Clock.fixed(now, ZoneOffset.UTC));

        OrderItem item = new OrderItem();
        item.setId(itemId);
        item.setOrderId(orderId);
        item.setCurrency("TRY");
        item.setNetAmount(new BigDecimal("5227.20"));
        item.setServiceFeeAmount(new BigDecimal("150.00"));
        Order order = new Order();
        order.setId(orderId);
        order.setCustomerId(UUID.randomUUID());
        when(items.findDuffelItemsToEarn(now.minusSeconds(24 * 3600))).thenReturn(List.of(item));
        when(orders.findById(orderId)).thenReturn(Optional.of(order));

        assertEquals(1, job.publishDue());
        ArgumentCaptor<OrderItemRedeemedEvent> e = ArgumentCaptor.forClass(OrderItemRedeemedEvent.class);
        verify(events).publishOrderItemRedeemed(e.capture());
        assertEquals(0, new BigDecimal("5227.20").compareTo(e.getValue().getAmount()));
        assertEquals(now, item.getEarnEventPublishedAt());
    }
}
