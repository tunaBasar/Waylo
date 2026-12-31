package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.client.CheckinClient;
import com.waylo.packagebookingservice.client.HotelHoldClient;
import com.waylo.packagebookingservice.client.PaymentEscrowClient;
import com.waylo.packagebookingservice.domain.Order;
import com.waylo.packagebookingservice.domain.OrderItem;
import com.waylo.packagebookingservice.domain.OrderItemVertical;
import com.waylo.packagebookingservice.domain.OrderStatus;
import com.waylo.packagebookingservice.dto.CancelQuoteResponse;
import com.waylo.packagebookingservice.event.OrderCancelledEvent;
import com.waylo.packagebookingservice.event.OrderEventPublisher;
import com.waylo.packagebookingservice.exception.AccessDeniedException;
import com.waylo.packagebookingservice.exception.BusinessRuleException;
import com.waylo.packagebookingservice.exception.SplitException;
import com.waylo.packagebookingservice.repository.OrderItemRepository;
import com.waylo.packagebookingservice.repository.OrderRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/** ITEM-CANCEL-CONTRACT.md (D105): the customer cancels one HOTEL, CAR or BUS item of a confirmed order. */
class ItemCancelTest {

    private final UUID customerId = UUID.randomUUID();
    private final UUID orderId = UUID.randomUUID();
    private final UUID HOTEL_HOLD = UUID.randomUUID();
    private OrderRepository orderRepository;
    private OrderItemRepository itemRepository;
    private PaymentEscrowClient escrow;
    private HotelHoldClient hotelHolds;
    private VoucherService vouchers;
    private OrderEventPublisher events;
    private OrderServiceImpl service;
    private Order order;
    private OrderItem hotel;
    private OrderItem flight;
    private final com.waylo.packagebookingservice.client.CrmClient crm = mock(com.waylo.packagebookingservice.client.CrmClient.class);

    @BeforeEach
    void setUp() {
        orderRepository = mock(OrderRepository.class);
        itemRepository = mock(OrderItemRepository.class);
        escrow = mock(PaymentEscrowClient.class);
        hotelHolds = mock(HotelHoldClient.class);
        vouchers = mock(VoucherService.class);
        events = mock(OrderEventPublisher.class);
        service = new OrderServiceImpl(orderRepository, itemRepository, events, hotelHolds,
                mock(com.waylo.packagebookingservice.client.CarHoldClient.class),
                mock(com.waylo.packagebookingservice.client.BusHoldClient.class),
                mock(com.waylo.packagebookingservice.client.FlightHoldClient.class),
                UUID.randomUUID().toString(), escrow, vouchers,
                new PricingApplier(mock(com.waylo.packagebookingservice.client.PricingClient.class)),
                new CancellationPolicyResolver("", "", "", "", "FREE_UNTIL", "24"),
                mock(com.waylo.packagebookingservice.repository.OrderSplitRepository.class),
                mock(com.waylo.packagebookingservice.repository.OrderSplitShareRepository.class),
                crm, mock(CheckinClient.class));
        order = new Order();
        order.setId(orderId);
        order.setCustomerId(customerId);
        order.setCurrency("TRY");
        order.setStatus(OrderStatus.CONFIRMED);
        order.setTotalAmount(new BigDecimal("3000.00"));
        when(orderRepository.findById(orderId)).thenReturn(Optional.of(order));
        when(orderRepository.saveAndFlush(any(Order.class))).thenAnswer(i -> i.getArgument(0));
        hotel = item(OrderItemVertical.HOTEL, HOTEL_HOLD);
        hotel.setCheckIn(LocalDate.now().plusDays(30));
        hotel.setCheckOut(LocalDate.now().plusDays(32));
        hotel.setCancellationPolicy("FREE_CANCELLATION");
        flight = item(OrderItemVertical.FLIGHT, UUID.randomUUID());
        flight.setSupplier("DUFFEL");
        when(itemRepository.findByOrderId(orderId)).thenAnswer(i -> List.of(hotel, flight));
        when(itemRepository.findById(hotel.getId())).thenReturn(Optional.of(hotel));
        when(itemRepository.findById(flight.getId())).thenReturn(Optional.of(flight));
    }

    private OrderItem item(OrderItemVertical v, UUID ref) {
        OrderItem i = new OrderItem();
        i.setId(UUID.randomUUID());
        i.setOrderId(orderId);
        i.setVertical(v);
        i.setFulfillmentRef(ref);
        i.setDescription(v.name());
        i.setUnitAmount(new BigDecimal("1500.00"));
        i.setQuantity(1);
        return i;
    }

    private static PaymentEscrowClient.CancellationDto dto(OrderItem i, String outcome, boolean cancellable, String blocked,
                                                           String refund) {
        BigDecimal r = new BigDecimal(refund);
        return new PaymentEscrowClient.CancellationDto(i.getId(), outcome, cancellable, blocked, new BigDecimal("1500.00"), r,
                BigDecimal.ZERO, BigDecimal.ZERO, "TRY", "HELD");
    }

    private void escrowAnswers(OrderItem i, PaymentEscrowClient.CancellationDto d) {
        when(escrow.preview(eq(i.getId()), any())).thenReturn(new PaymentEscrowClient.Envelope<>(true, d, null));
        when(escrow.cancel(eq(i.getId()), any())).thenReturn(new PaymentEscrowClient.Envelope<>(true, d, null));
    }

    @Test
    void splitOrder_quoteAnswerAndEvent_carryEveryPayersPart_12_11() {
        UUID friend = UUID.randomUUID();
        // payment-service answers with the stored rows: the owner second on purpose, the answer lists the owner first
        var d = new PaymentEscrowClient.CancellationDto(hotel.getId(), "REFUND", true, null, new BigDecimal("1500.00"),
                new BigDecimal("1500.00"), BigDecimal.ZERO, BigDecimal.ZERO, "TRY", "HELD", List.of(
                new PaymentEscrowClient.PayerRefundDto(friend, new BigDecimal("750.00")),
                new PaymentEscrowClient.PayerRefundDto(customerId, new BigDecimal("750.00"))));
        escrowAnswers(hotel, d);
        when(crm.displayNames(any())).thenReturn(new com.waylo.packagebookingservice.client.CrmClient.Envelope<>(true,
                java.util.Map.of(customerId.toString(), "Gamze Ö.", friend.toString(), "Ahmet D."), null));

        CancelQuoteResponse quote = service.itemCancelQuote(customerId, orderId, hotel.getId());
        CancelQuoteResponse done = service.itemCancel(customerId, orderId, hotel.getId());

        for (CancelQuoteResponse r : List.of(quote, done)) {
            assertThat(r.payerRefunds()).extracting(com.waylo.packagebookingservice.dto.PayerRefund::userId)
                    .containsExactly(customerId, friend);
            assertThat(r.payerRefunds()).extracting(com.waylo.packagebookingservice.dto.PayerRefund::displayName)
                    .containsExactly("Gamze Ö.", "Ahmet D.");
            assertThat(r.payerRefunds().stream().map(com.waylo.packagebookingservice.dto.PayerRefund::amount)
                    .reduce(BigDecimal.ZERO, BigDecimal::add)).isEqualByComparingTo(r.refundTry());
        }
        ArgumentCaptor<OrderCancelledEvent> ev = ArgumentCaptor.forClass(OrderCancelledEvent.class);
        verify(events).publishOrderCancelled(ev.capture());
        assertThat(ev.getValue().getPayerRefunds()).isEqualTo(done.payerRefunds());
    }

    @Test
    void singlePayerOrder_hasNoPayerList() {
        escrowAnswers(hotel, dto(hotel, "REFUND", true, null, "1500.00"));
        assertThat(service.itemCancelQuote(customerId, orderId, hotel.getId()).payerRefunds()).isEmpty();
        assertThat(service.itemCancel(customerId, orderId, hotel.getId()).payerRefunds()).isEmpty();
        verifyNoInteractions(crm);
    }

    @Test
    void hotelInsideFreeWindow_isRefundedOnItsOwnItem_orderStaysConfirmed() {
        escrowAnswers(hotel, dto(hotel, "REFUND", true, null, "1500.00"));

        CancelQuoteResponse quote = service.itemCancelQuote(customerId, orderId, hotel.getId());
        assertThat(quote.refundTry()).isEqualByComparingTo("1500.00");
        assertThat(quote.quoteId()).isNull();
        assertThat(hotel.getCancelOutcome()).isNull(); // the quote changes nothing
        verify(escrow, never()).cancel(any(), any());

        CancelQuoteResponse done = service.itemCancel(customerId, orderId, hotel.getId());

        assertThat(done.refundTry()).isEqualByComparingTo("1500.00");
        assertThat(hotel.getCancelOutcome()).isEqualTo("REFUND");
        assertThat(hotel.getRefundAmount()).isEqualByComparingTo("1500.00");
        assertThat(order.getStatus()).isEqualTo(OrderStatus.CONFIRMED);
        verify(escrow).cancel(eq(hotel.getId()), any());
        verify(escrow, never()).cancel(eq(flight.getId()), any()); // the settled flight is untouched
        verify(hotelHolds).release(HOTEL_HOLD);
        verify(vouchers).voidForItem(hotel.getId());
        ArgumentCaptor<OrderCancelledEvent> ev = ArgumentCaptor.forClass(OrderCancelledEvent.class);
        verify(events).publishOrderCancelled(ev.capture());
        assertThat(ev.getValue().getRefundAmount()).isEqualByComparingTo("1500.00");
    }

    @Test
    void lastActiveItem_endsTheOrderCancelled() {
        flight.setCancelOutcome("REFUND"); // the flight was cancelled earlier through the DUFFEL item cancel
        escrowAnswers(hotel, dto(hotel, "REFUND", true, null, "1500.00"));

        service.itemCancel(customerId, orderId, hotel.getId());

        assertThat(order.getStatus()).isEqualTo(OrderStatus.CANCELLED);
        verify(orderRepository).saveAndFlush(order);
        verify(events).publishOrderCancelled(any(OrderCancelledEvent.class));
    }

    @Test
    void nonRefundableHotel_isReleasedToThePartner_refundIsZero() {
        hotel.setCancellationPolicy("NON_REFUNDABLE");
        escrowAnswers(hotel, dto(hotel, "NO_REFUND", true, null, "0.00"));

        assertThat(service.itemCancelQuote(customerId, orderId, hotel.getId()).refundTry()).isEqualByComparingTo("0");
        CancelQuoteResponse done = service.itemCancel(customerId, orderId, hotel.getId());

        assertThat(done.refundTry()).isEqualByComparingTo("0");
        assertThat(hotel.getCancelOutcome()).isEqualTo("NO_REFUND");
        assertThat(order.getStatus()).isEqualTo(OrderStatus.CONFIRMED);
        verify(hotelHolds).release(HOTEL_HOLD);
        verify(vouchers).voidForItem(hotel.getId());
    }

    @Test
    void secondCancelOfTheSameItem_is409AlreadyCancelled_andNothingMovesAgain() {
        escrowAnswers(hotel, dto(hotel, "REFUND", true, null, "1500.00"));
        service.itemCancel(customerId, orderId, hotel.getId());

        assertThatThrownBy(() -> service.itemCancel(customerId, orderId, hotel.getId()))
                .isInstanceOfSatisfying(SplitException.class, e -> {
                    assertThat(e.getStatus()).isEqualTo(409);
                    assertThat(e.getCode()).isEqualTo("ALREADY_CANCELLED");
                });
        verify(escrow).cancel(eq(hotel.getId()), any()); // only the first call
        verify(hotelHolds).release(HOTEL_HOLD);
    }

    @Test
    void duffelFlightItem_isNotServedByTheInternalItemCancel() {
        assertThatThrownBy(() -> service.itemCancel(customerId, orderId, flight.getId()))
                .isInstanceOfSatisfying(SplitException.class, e -> {
                    assertThat(e.getStatus()).isEqualTo(409);
                    assertThat(e.getCode()).isEqualTo("CANCEL_NOT_AVAILABLE");
                });
        verifyNoInteractions(escrow);
    }

    @Test
    void unpaidOrder_isNotCancellable() {
        order.setStatus(OrderStatus.PENDING);
        assertThatThrownBy(() -> service.itemCancel(customerId, orderId, hotel.getId()))
                .isInstanceOfSatisfying(SplitException.class, e -> assertThat(e.getCode()).isEqualTo("CANCEL_NOT_AVAILABLE"));
        verifyNoInteractions(escrow);
    }

    @Test
    void settledItem_is422EscrowAlreadyReleased() {
        escrowAnswers(hotel, dto(hotel, "NO_REFUND", false, "ALREADY_RELEASED", "0.00"));
        assertThatThrownBy(() -> service.itemCancel(customerId, orderId, hotel.getId()))
                .isInstanceOfSatisfying(BusinessRuleException.class, e -> assertThat(e.getRuleCode()).isEqualTo("ESCROW_ALREADY_RELEASED"));
        verify(escrow, never()).cancel(any(), any());
        verify(hotelHolds, never()).release(any());
    }

    @Test
    void anotherCustomer_isRefused() {
        assertThatThrownBy(() -> service.itemCancel(UUID.randomUUID(), orderId, hotel.getId()))
                .isInstanceOf(AccessDeniedException.class);
        verifyNoInteractions(escrow);
    }
}
