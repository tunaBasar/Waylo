package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.client.FlightHoldClient;
import com.waylo.packagebookingservice.client.PaymentEscrowClient;
import com.waylo.packagebookingservice.domain.Order;
import com.waylo.packagebookingservice.domain.OrderItem;
import com.waylo.packagebookingservice.domain.OrderItemVertical;
import com.waylo.packagebookingservice.domain.OrderStatus;
import com.waylo.packagebookingservice.dto.CancelQuoteResponse;
import com.waylo.packagebookingservice.dto.FlightItemDetails;
import com.waylo.packagebookingservice.event.OrderCancelledEvent;
import com.waylo.packagebookingservice.event.OrderEventPublisher;
import com.waylo.packagebookingservice.exception.AccessDeniedException;
import com.waylo.packagebookingservice.exception.SplitException;
import com.waylo.packagebookingservice.repository.OrderItemRepository;
import com.waylo.packagebookingservice.repository.OrderRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.InOrder;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionStatus;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

/** DUFFEL order rules of package-booking (DUFFEL-ADAPTER-CONTRACT.md 3.3, 3.5, 5). */
class DuffelOrderRulesTest {

    // ---------- identity, offers, texts ----------

    @Test
    void duffelOfferNeedsNoIdentityButInternalDoes() {
        PassengerIdentity.Identity none = OrderServiceImpl.identityFor("P: ", "DFL.abc.def", null, null, null);
        assertNull(none.type());
        assertNull(none.number());
        assertThrows(RuntimeException.class, () -> OrderServiceImpl.identityFor("P: ", "abc.def", null, null, null));
        // given identity on a DUFFEL offer is still validated
        assertThrows(RuntimeException.class, () -> OrderServiceImpl.identityFor("P: ", "DFL.x.y", "TCKN", "123", null));
    }

    @Test
    void ticketFailureTextIsTurkishWithReason() {
        assertEquals("Bilet kesilemedi: uçuşun fiyatı değişti. Ödemeniz iade edildi.",
                OrderServiceImpl.ticketFailureText("FARE_CHANGED"));
        assertEquals("Bilet kesilemedi: havayoluna şu an ulaşılamıyor. Ödemeniz iade edildi.",
                OrderServiceImpl.ticketFailureText("SUPPLIER_UNAVAILABLE"));
    }

    @Test
    void ticketNumbersSplitFromStoredList() {
        FlightItemDetails d = new FlightItemDetails("ZZ1", null, null, null, "A", "B", "PNR", "111, 222", "DUFFEL",
                null, null, null, "Duffel Airways");
        assertEquals(List.of("111", "222"), d.ticketNumbers());
    }

    // ---------- two-step cancel ----------

    OrderRepository orders = mock(OrderRepository.class);
    OrderItemRepository items = mock(OrderItemRepository.class);
    FlightHoldClient flight = mock(FlightHoldClient.class);
    PaymentEscrowClient escrow = mock(PaymentEscrowClient.class);
    OrderEventPublisher events = mock(OrderEventPublisher.class);
    PlatformTransactionManager txManager = mock(PlatformTransactionManager.class);
    DuffelItemCancelService service = new DuffelItemCancelService(orders, items, flight, escrow, events, txManager);

    UUID user = UUID.randomUUID();
    UUID orderId = UUID.randomUUID();
    UUID itemId = UUID.randomUUID();
    UUID holdId = UUID.randomUUID();
    Order order;
    OrderItem item;

    @BeforeEach
    void setUp() {
        order = new Order();
        order.setId(orderId);
        order.setCustomerId(user);
        order.setCurrency("TRY");
        order.setStatus(OrderStatus.CONFIRMED);
        item = new OrderItem();
        item.setId(itemId);
        item.setOrderId(orderId);
        item.setVertical(OrderItemVertical.FLIGHT);
        item.setSupplier("DUFFEL");
        item.setFulfillmentRef(holdId);
        item.setUnitAmount(new BigDecimal("4000.00"));
        item.setQuantity(1);
        item.setDescription("TK100 IST-ESB");
        when(orders.findById(orderId)).thenReturn(Optional.of(order));
        when(items.findById(itemId)).thenReturn(Optional.of(item));
        when(items.findByOrderId(orderId)).thenReturn(List.of(item));
        when(items.saveAndFlush(any())).thenAnswer(i -> i.getArgument(0));
    }

    static FlightHoldClient.RefundQuoteDto quote(String refundTo, String refundTry) {
        return new FlightHoldClient.RefundQuoteDto(UUID.randomUUID(), "TRY", new BigDecimal(refundTry), new BigDecimal("77.40"),
                "Havayolunun ücret kuralları geçerlidir", "ore_1", refundTo, Instant.parse("2026-12-20T09:15:00Z"), "USD");
    }

    @Test
    void quoteShowsRefundBeforeAgreeing() {
        when(flight.refundQuote(holdId)).thenReturn(new FlightHoldClient.Envelope<>(true, quote("balance", "3951.02"), null));
        CancelQuoteResponse r = service.quote(user, orderId, itemId);
        assertEquals("ore_1", r.quoteId());
        assertEquals(new BigDecimal("3951.02"), r.refundTry());
        assertEquals("USD", r.supplierCurrency());
        assertNull(r.message());
        verifyNoInteractions(escrow);
    }

    @Test
    void airlineCreditsCarryTheText() {
        when(flight.refundQuote(holdId)).thenReturn(new FlightHoldClient.Envelope<>(true, quote("airline_credits", "0.00"), null));
        assertEquals("İade, havayolu kredisi olarak verilir; kod e-postayla gönderilir.",
                service.quote(user, orderId, itemId).message());
    }

    @Test
    void confirmRefundsTheQuotedTryAndCancelsTheOrder() {
        when(flight.confirmRefund(holdId, "ore_1")).thenReturn(new FlightHoldClient.Envelope<>(true, quote("balance", "3951.02"), null));
        service.cancel(user, orderId, itemId, "ore_1");
        verify(escrow).settledRefund(eq(itemId), eq(new PaymentEscrowClient.SettledRefund(new BigDecimal("3951.02"))));
        assertEquals("REFUND", item.getCancelOutcome());
        assertEquals(new BigDecimal("3951.02"), item.getRefundAmount());
        assertEquals(OrderStatus.CANCELLED, order.getStatus());
        ArgumentCaptor<OrderCancelledEvent> e = ArgumentCaptor.forClass(OrderCancelledEvent.class);
        verify(events).publishOrderCancelled(e.capture());
        assertFalse(e.getValue().isItemCancel()); // the only item: the whole order ends cancelled
        assertEquals(1, e.getValue().getItems().size());
        assertEquals("FLIGHT", e.getValue().getItems().get(0).vertical());
    }

    @Test
    void otherActiveItemKeepsTheOrderConfirmed_andTheEventIsAnItemCancel() {
        OrderItem hotel = new OrderItem();
        hotel.setId(UUID.randomUUID());
        hotel.setOrderId(orderId);
        hotel.setVertical(OrderItemVertical.HOTEL);
        hotel.setUnitAmount(new BigDecimal("1500.00"));
        hotel.setQuantity(1);
        when(items.findByOrderId(orderId)).thenReturn(List.of(item, hotel));
        when(flight.confirmRefund(holdId, "ore_1")).thenReturn(new FlightHoldClient.Envelope<>(true, quote("balance", "3951.02"), null));
        service.cancel(user, orderId, itemId, "ore_1");
        assertEquals(OrderStatus.CONFIRMED, order.getStatus());
        ArgumentCaptor<OrderCancelledEvent> e = ArgumentCaptor.forClass(OrderCancelledEvent.class);
        verify(events).publishOrderCancelled(e.capture());
        assertTrue(e.getValue().isItemCancel());
        assertEquals(1, e.getValue().getItems().size());
        assertEquals("FLIGHT", e.getValue().getItems().get(0).vertical());
        assertEquals(new BigDecimal("3951.02"), e.getValue().getRefundAmount());
    }

    @Test
    void confirmCallsRemotesOutsideAndWritesOutboxInsideOneTransaction() {
        when(txManager.getTransaction(any())).thenReturn(mock(TransactionStatus.class));
        when(flight.confirmRefund(holdId, "ore_1")).thenReturn(new FlightHoldClient.Envelope<>(true, quote("balance", "3951.02"), null));
        service.cancel(user, orderId, itemId, "ore_1");
        InOrder order = inOrder(flight, escrow, txManager, items, events);
        order.verify(flight).confirmRefund(holdId, "ore_1");
        order.verify(escrow).settledRefund(eq(itemId), any());
        order.verify(txManager).getTransaction(any());
        order.verify(items).saveAndFlush(item);
        order.verify(events).publishOrderCancelled(any());
        order.verify(txManager).commit(any());
    }

    @Test
    void secondConfirmPublishesNoSecondEvent() {
        when(flight.confirmRefund(holdId, "ore_1")).thenReturn(new FlightHoldClient.Envelope<>(true, quote("balance", "3951.02"), null));
        service.cancel(user, orderId, itemId, "ore_1");
        service.cancel(user, orderId, itemId, "ore_1");
        verify(events, times(1)).publishOrderCancelled(any());
    }

    @Test
    void airlineCreditsRefundNothingInMoney() {
        when(flight.confirmRefund(holdId, "ore_1")).thenReturn(new FlightHoldClient.Envelope<>(true, quote("airline_credits", "0.00"), null));
        service.cancel(user, orderId, itemId, "ore_1");
        verify(escrow, never()).settledRefund(any(), any());
        assertEquals("REFUND", item.getCancelOutcome());
    }

    @Test
    void internalItemIsNotCancellableThisWay() {
        item.setSupplier("INTERNAL");
        SplitException e = assertThrows(SplitException.class, () -> service.quote(user, orderId, itemId));
        assertEquals("CANCEL_NOT_AVAILABLE", e.getCode());
    }

    @Test
    void onlyTheOwner() {
        assertThrows(AccessDeniedException.class, () -> service.quote(UUID.randomUUID(), orderId, itemId));
    }
}
