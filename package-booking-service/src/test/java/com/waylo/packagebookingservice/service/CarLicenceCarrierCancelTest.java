package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.client.LoyaltyClient;
import com.waylo.packagebookingservice.client.PaymentEscrowClient;
import com.waylo.packagebookingservice.domain.Order;
import com.waylo.packagebookingservice.domain.OrderItem;
import com.waylo.packagebookingservice.domain.OrderItemVertical;
import com.waylo.packagebookingservice.domain.OrderStatus;
import com.waylo.packagebookingservice.event.OrderCancelledEvent;
import com.waylo.packagebookingservice.event.OrderEventPublisher;
import com.waylo.packagebookingservice.repository.OrderItemRepository;
import com.waylo.packagebookingservice.repository.OrderRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

/**
 * DECISIONS-3112 2.3: the licence deadline cancel of a CAR item goes through the existing seller/Waylo cancel path
 * (carrierCancelBus): FREE_CANCELLATION whatever the item's own terms, each payer gets his own share, points come back,
 * other items of the order stay untouched. Money rule: collected = refunded + held + released.
 */
class CarLicenceCarrierCancelTest {

    private final OrderRepository orders = mock(OrderRepository.class);
    private final OrderItemRepository items = mock(OrderItemRepository.class);
    private final OrderEventPublisher events = mock(OrderEventPublisher.class);
    private final PaymentEscrowClient escrow = mock(PaymentEscrowClient.class);
    private final VoucherService vouchers = mock(VoucherService.class);
    private final LoyaltyClient loyalty = mock(LoyaltyClient.class);
    private final com.waylo.packagebookingservice.client.CrmClient crm = mock(com.waylo.packagebookingservice.client.CrmClient.class);
    private OrderServiceImpl service;

    private final UUID owner = UUID.randomUUID();
    private final UUID friend = UUID.randomUUID();
    private final UUID orderId = UUID.randomUUID();
    private final UUID rentalId = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        PricingApplier pricing = new PricingApplier(mock(com.waylo.packagebookingservice.client.PricingClient.class));
        pricing.setLoyaltyClient(loyalty);
        service = new OrderServiceImpl(orders, items, events, mock(com.waylo.packagebookingservice.client.HotelHoldClient.class),
                mock(com.waylo.packagebookingservice.client.CarHoldClient.class), mock(com.waylo.packagebookingservice.client.BusHoldClient.class),
                mock(com.waylo.packagebookingservice.client.FlightHoldClient.class), UUID.randomUUID().toString(), escrow, vouchers, pricing,
                new CancellationPolicyResolver("", "", "NON_REFUNDABLE", "", "FREE_UNTIL", "24"),
                mock(com.waylo.packagebookingservice.repository.OrderSplitRepository.class),
                mock(com.waylo.packagebookingservice.repository.OrderSplitShareRepository.class), crm,
                mock(com.waylo.packagebookingservice.client.CheckinClient.class));
        Order order = new Order();
        order.setId(orderId);
        order.setCustomerId(owner);
        order.setCurrency("TRY");
        order.setStatus(OrderStatus.CONFIRMED);
        order.setTotalAmount(new BigDecimal("1300.00"));
        when(orders.findById(orderId)).thenReturn(Optional.of(order));
        when(orders.saveAndFlush(any(Order.class))).thenAnswer(i -> i.getArgument(0));
    }

    private OrderItem item(OrderItemVertical v, UUID ref, String amount) {
        OrderItem i = new OrderItem();
        i.setId(UUID.randomUUID());
        i.setOrderId(orderId);
        i.setVertical(v);
        i.setFulfillmentRef(ref);
        i.setUnitAmount(new BigDecimal(amount));
        i.setQuantity(1);
        i.setCurrency("TRY");
        i.setDescription(v.name());
        i.setPickupAt(java.time.LocalDateTime.of(2027, 2, 10, 10, 0));
        return i;
    }

    private static PaymentEscrowClient.Envelope<PaymentEscrowClient.CancellationDto> refund(OrderItem i, String charged,
                                                                                          List<PaymentEscrowClient.PayerRefundDto> payers) {
        return new PaymentEscrowClient.Envelope<>(true, new PaymentEscrowClient.CancellationDto(i.getId(), "REFUND", true, null,
                new BigDecimal(charged), new BigDecimal(charged), BigDecimal.ZERO, BigDecimal.ZERO, "TRY", "REFUNDED", payers), null);
    }

    private static PaymentEscrowClient.Envelope<PaymentEscrowClient.CancellationDto> cancellable(OrderItem i) {
        return new PaymentEscrowClient.Envelope<>(true, new PaymentEscrowClient.CancellationDto(i.getId(), "NO_REFUND", true, null,
                new BigDecimal("1.00"), BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO, "TRY", "HELD"), null);
    }

    private OrderCancelledEvent event() {
        var c = ArgumentCaptor.forClass(OrderCancelledEvent.class);
        verify(events).publishOrderCancelled(c.capture());
        return c.getValue();
    }

    @Test
    void splitOrder_eachPayerGetsHisOwnShareBack_inFull() {
        OrderItem car = item(OrderItemVertical.CAR, rentalId, "900.00");
        when(items.findByOrderId(orderId)).thenReturn(List.of(car));
        when(escrow.preview(eq(car.getId()), any())).thenReturn(cancellable(car));
        when(escrow.cancel(eq(car.getId()), any())).thenReturn(refund(car, "900.00", List.of(
                new PaymentEscrowClient.PayerRefundDto(owner, new BigDecimal("300.00")),
                new PaymentEscrowClient.PayerRefundDto(friend, new BigDecimal("600.00")))));

        service.carrierCancelBus(orderId, List.of(rentalId), "Ehliyet");

        OrderCancelledEvent e = event();
        assertThat(e.getRefundAmount()).isEqualByComparingTo("900.00");
        assertThat(e.getPayerRefunds()).extracting(p -> p.userId()).containsExactly(owner, friend);
        assertThat(e.getPayerRefunds()).extracting(p -> p.amount().toPlainString()).containsExactly("300.00", "600.00");
        // collected 900 = refunded 300 + 600, nothing held or released
        BigDecimal refunded = e.getPayerRefunds().stream().map(p -> p.amount()).reduce(BigDecimal.ZERO, BigDecimal::add);
        assertThat(refunded).isEqualByComparingTo("900.00");
        assertThat(e.getCancelReason()).isEqualTo("Ehliyet");
    }

    @Test
    void nonRefundableCarWithPromoAndPoints_isRefundedInFullUnderFreeCancellation_andPointsComeBack() {
        OrderItem car = item(OrderItemVertical.CAR, rentalId, "1000.00");
        car.setDiscountAmount(new BigDecimal("100.00"));
        car.setPromoCode("KIS10");
        car.setLoyaltyPoints(50);
        when(items.findByOrderId(orderId)).thenReturn(List.of(car));
        when(escrow.preview(eq(car.getId()), any())).thenReturn(cancellable(car));
        // the customer paid 900 net of the promo; Waylo's cancel gives all of it back although the item was non refundable
        when(escrow.cancel(eq(car.getId()), any())).thenReturn(refund(car, "900.00", null));

        service.carrierCancelBus(orderId, List.of(rentalId), "Ehliyet");

        verify(escrow).cancel(eq(car.getId()), argThat(p -> "FREE_CANCELLATION".equals(p.policy())));
        verify(loyalty).giveBack(eq(orderId), argThat(r -> r.itemPoints() == 50 && r.refundAmount().compareTo(new BigDecimal("900.00")) == 0));
        assertThat(car.getCancelOutcome()).isEqualTo("REFUND");
        assertThat(car.getRefundAmount()).isEqualByComparingTo("900.00");
        assertThat(event().getRefundAmount()).isEqualByComparingTo("900.00");
        verify(vouchers).voidForItem(car.getId());
    }

    @Test
    void otherItemsOfTheOrderStayUntouched_orderStaysConfirmed() {
        OrderItem hotel = item(OrderItemVertical.HOTEL, UUID.randomUUID(), "400.00");
        OrderItem bus = item(OrderItemVertical.BUS, UUID.randomUUID(), "100.00");
        OrderItem car = item(OrderItemVertical.CAR, rentalId, "800.00");
        when(items.findByOrderId(orderId)).thenReturn(List.of(hotel, bus, car));
        when(escrow.preview(eq(car.getId()), any())).thenReturn(cancellable(car));
        when(escrow.cancel(eq(car.getId()), any())).thenReturn(refund(car, "800.00", null));

        service.carrierCancelBus(orderId, List.of(rentalId), "Ehliyet");

        verify(escrow, never()).cancel(eq(hotel.getId()), any());
        verify(escrow, never()).cancel(eq(bus.getId()), any());
        verify(escrow, never()).preview(eq(hotel.getId()), any());
        assertThat(hotel.getCancelOutcome()).isNull();
        assertThat(bus.getCancelOutcome()).isNull();
        verify(orders, never()).saveAndFlush(any());
        verify(vouchers, never()).voidForOrder(any());
        verify(vouchers).voidForItem(car.getId());
        verify(vouchers, never()).voidForItem(hotel.getId());
        assertThat(event().getItems()).hasSize(1);
    }

    @Test
    void customerCancelAtTheSameMoment_takesTheSameLocksFirst_andFindsTheCarAlreadyEnded() {
        OrderItem car = item(OrderItemVertical.CAR, rentalId, "800.00");
        car.setCancelOutcome("REFUND"); // the licence refund committed while the customer waited for the locks
        when(items.findById(car.getId())).thenReturn(Optional.of(car));
        org.assertj.core.api.Assertions.assertThatThrownBy(() -> service.itemCancel(owner, orderId, car.getId()))
                .hasMessageContaining("zaten iptal");
        var o = inOrder(items);
        o.verify(items).lockVoucherOfItem(car.getId());
        o.verify(items).lockItem(car.getId());
        o.verify(items).findById(car.getId());
        verifyNoInteractions(escrow);
        verify(events, never()).publishOrderCancelled(any());
    }

    @Test
    void secondDelivery_refundsNothingAgain() {
        OrderItem car = item(OrderItemVertical.CAR, rentalId, "800.00");
        car.setCancelOutcome("REFUND");
        when(items.findByOrderId(orderId)).thenReturn(List.of(car));
        service.carrierCancelBus(orderId, List.of(rentalId), "Ehliyet");
        verifyNoInteractions(escrow);
        verify(events, never()).publishOrderCancelled(any());
    }

    @Test
    void lastItem_cancelsTheOrder() {
        OrderItem car = item(OrderItemVertical.CAR, rentalId, "800.00");
        when(items.findByOrderId(orderId)).thenReturn(List.of(car));
        when(escrow.preview(eq(car.getId()), any())).thenReturn(cancellable(car));
        when(escrow.cancel(eq(car.getId()), any())).thenAnswer(i -> {
            car.setCancelOutcome("REFUND");
            return refund(car, "800.00", null);
        });
        service.carrierCancelBus(orderId, List.of(rentalId), "Ehliyet");
        verify(orders).saveAndFlush(argThat(o -> o.getStatus() == OrderStatus.CANCELLED));
        verify(vouchers).voidForOrder(orderId);
        assertThat(Instant.now()).isNotNull();
    }
}
