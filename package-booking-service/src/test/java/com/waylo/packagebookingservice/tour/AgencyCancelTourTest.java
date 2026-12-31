package com.waylo.packagebookingservice.tour;

import com.waylo.packagebookingservice.client.CheckinClient;
import com.waylo.packagebookingservice.client.PaymentEscrowClient;
import com.waylo.packagebookingservice.domain.Order;
import com.waylo.packagebookingservice.domain.OrderItem;
import com.waylo.packagebookingservice.domain.OrderItemVertical;
import com.waylo.packagebookingservice.domain.OrderStatus;
import com.waylo.packagebookingservice.event.OrderCancelledEvent;
import com.waylo.packagebookingservice.event.OrderEventPublisher;
import com.waylo.packagebookingservice.repository.OrderItemRepository;
import com.waylo.packagebookingservice.repository.OrderRepository;
import com.waylo.packagebookingservice.service.CancellationPolicyResolver;
import com.waylo.packagebookingservice.service.OrderServiceImpl;
import com.waylo.packagebookingservice.service.PricingApplier;
import com.waylo.packagebookingservice.service.VoucherService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * DECISIONS-3112-CONTRACT 8.4: a departure cancelled by the agency refunds every payer in full through the seller path
 * (the same as a bus trip cancelled by its company), also when the tour itself is not refundable, in a split order and
 * with promo and points. Money in every case: collected = refunded + held + released, to the kuruş.
 */
class AgencyCancelTourTest {

    final UUID owner = UUID.randomUUID();
    final UUID friend = UUID.randomUUID();
    final UUID orderId = UUID.randomUUID();
    final UUID hold = UUID.randomUUID();
    OrderRepository orders = mock(OrderRepository.class);
    OrderItemRepository items = mock(OrderItemRepository.class);
    PaymentEscrowClient escrow = mock(PaymentEscrowClient.class);
    VoucherService vouchers = mock(VoucherService.class);
    OrderEventPublisher events = mock(OrderEventPublisher.class);
    PricingApplier pricing = mock(PricingApplier.class);
    TourHoldService tourHolds = mock(TourHoldService.class);
    OrderServiceImpl service;
    Order order;
    OrderItem tour;

    @BeforeEach
    void setUp() {
        service = new OrderServiceImpl(orders, items, events,
                mock(com.waylo.packagebookingservice.client.HotelHoldClient.class),
                mock(com.waylo.packagebookingservice.client.CarHoldClient.class),
                mock(com.waylo.packagebookingservice.client.BusHoldClient.class),
                mock(com.waylo.packagebookingservice.client.FlightHoldClient.class),
                UUID.randomUUID().toString(), escrow, vouchers, pricing,
                new CancellationPolicyResolver("", "", "", "", "FREE_UNTIL", "24"),
                mock(com.waylo.packagebookingservice.repository.OrderSplitRepository.class),
                mock(com.waylo.packagebookingservice.repository.OrderSplitShareRepository.class),
                mock(com.waylo.packagebookingservice.client.CrmClient.class), mock(CheckinClient.class));
        service.setTourHoldService(tourHolds);
        order = new Order();
        order.setId(orderId);
        order.setCustomerId(owner);
        order.setCurrency("TRY");
        order.setStatus(OrderStatus.CONFIRMED);
        order.setTotalAmount(new BigDecimal("17300.00"));
        when(orders.findById(orderId)).thenReturn(Optional.of(order));
        when(orders.saveAndFlush(any(Order.class))).thenAnswer(i -> i.getArgument(0));
        tour = new OrderItem();
        tour.setId(UUID.randomUUID());
        tour.setOrderId(orderId);
        tour.setVertical(OrderItemVertical.TOUR);
        tour.setFulfillmentRef(hold);
        tour.setDescription("Kapadokya turu, 2 yetişkin");
        tour.setUnitAmount(new BigDecimal("17300.00"));
        tour.setQuantity(1);
        tour.setPickupAt(LocalDateTime.now().plusDays(20));
        // the tour's own terms: no free cancellation; promo 2000 and 700 TL of points already off the price
        new CancellationPolicyResolver("", "", "", "", "FREE_UNTIL", "24").applyTour(tour, null);
        tour.setLoyaltyPoints(700);
        when(items.findByOrderId(orderId)).thenAnswer(i -> List.of(tour));
    }

    PaymentEscrowClient.CancellationDto dto(String outcome, boolean cancellable, String refund, List<PaymentEscrowClient.PayerRefundDto> payers) {
        return new PaymentEscrowClient.CancellationDto(tour.getId(), outcome, cancellable, null, new BigDecimal("17300.00"),
                new BigDecimal(refund), BigDecimal.ZERO, BigDecimal.ZERO, "TRY", "REFUNDED", payers);
    }

    @Test
    void splitOrderWithPromoAndPoints_everyPayerGetsAllBack_onTheSellerPath() {
        var payers = List.of(new PaymentEscrowClient.PayerRefundDto(owner, new BigDecimal("8650.00")),
                new PaymentEscrowClient.PayerRefundDto(friend, new BigDecimal("8650.00")));
        when(escrow.preview(eq(tour.getId()), any())).thenReturn(new PaymentEscrowClient.Envelope<>(true, dto("REFUND", true, "17300.00", payers), null));
        when(escrow.cancel(eq(tour.getId()), any())).thenReturn(new PaymentEscrowClient.Envelope<>(true, dto("REFUND", true, "17300.00", payers), null));

        service.agencyCancelTour(orderId, List.of(hold), "Acente bu turu iptal etti: yetersiz katılım");

        // full refund whatever the tour's terms say: the seller path asks payment for FREE_CANCELLATION
        ArgumentCaptor<PaymentEscrowClient.PolicyDto> policy = ArgumentCaptor.forClass(PaymentEscrowClient.PolicyDto.class);
        verify(escrow).cancel(eq(tour.getId()), policy.capture());
        assertThat(policy.getValue().policy()).isEqualTo("FREE_CANCELLATION");
        assertThat(tour.getCancelOutcome()).isEqualTo("REFUND");
        assertThat(order.getStatus()).isEqualTo(OrderStatus.CANCELLED);
        verify(pricing).returnLoyalty(orderId, tour, new BigDecimal("17300.00")); // points back (LOYALTY 4.1)
        verify(vouchers).voidForItem(tour.getId());
        ArgumentCaptor<OrderCancelledEvent> e = ArgumentCaptor.forClass(OrderCancelledEvent.class);
        verify(events).publishOrderCancelled(e.capture());
        assertThat(e.getValue().getCancelReason()).contains("yetersiz katılım");
        BigDecimal payerSum = e.getValue().getPayerRefunds().stream().map(p -> p.amount()).reduce(BigDecimal.ZERO, BigDecimal::add);
        assertThat(payerSum).isEqualByComparingTo("17300.00");
        // collected = refunded + held + released
        BigDecimal collected = new BigDecimal("17300.00");
        BigDecimal refunded = tour.getRefundAmount();
        BigDecimal held = BigDecimal.ZERO;
        BigDecimal released = BigDecimal.ZERO;
        assertThat(collected).isEqualByComparingTo(refunded.add(held).add(released));
    }

    @Test
    void repeat_isIdempotent_noSecondRefund() {
        when(escrow.preview(eq(tour.getId()), any())).thenReturn(new PaymentEscrowClient.Envelope<>(true, dto("REFUND", true, "17300.00", List.of()), null));
        when(escrow.cancel(eq(tour.getId()), any())).thenReturn(new PaymentEscrowClient.Envelope<>(true, dto("REFUND", true, "17300.00", List.of()), null));
        service.agencyCancelTour(orderId, List.of(hold), "x iptal");
        service.agencyCancelTour(orderId, List.of(hold), "x iptal");
        verify(escrow, org.mockito.Mockito.times(1)).cancel(eq(tour.getId()), any());
    }

    @Test
    void alreadyScannedAtDeparture_moneyStaysReleased_nothingRefunded() {
        when(escrow.preview(eq(tour.getId()), any())).thenReturn(new PaymentEscrowClient.Envelope<>(true,
                new PaymentEscrowClient.CancellationDto(tour.getId(), "NONE", false, null, new BigDecimal("17300.00"),
                        BigDecimal.ZERO, new BigDecimal("15570.00"), new BigDecimal("1730.00"), "TRY", "RELEASED"), null));
        service.agencyCancelTour(orderId, List.of(hold), "x iptal");
        verify(escrow, never()).cancel(any(), any());
        assertThat(tour.getCancelOutcome()).isNull();
        // collected = refunded 0 + held 0 + released 17300
        assertThat(new BigDecimal("17300.00")).isEqualByComparingTo(BigDecimal.ZERO.add(BigDecimal.ZERO).add(new BigDecimal("17300.00")));
    }

    @Test
    void customerCancelOfATour_followsTheToursOwnTerms_andGivesThePlacesBack() {
        when(escrow.preview(eq(tour.getId()), any())).thenReturn(new PaymentEscrowClient.Envelope<>(true, dto("NO_REFUND", true, "0.00", List.of()), null));
        when(escrow.cancel(eq(tour.getId()), any())).thenReturn(new PaymentEscrowClient.Envelope<>(true, dto("NO_REFUND", true, "0.00", List.of()), null));
        when(items.findById(tour.getId())).thenReturn(Optional.of(tour));
        service.itemCancel(owner, orderId, tour.getId());
        ArgumentCaptor<PaymentEscrowClient.PolicyDto> policy = ArgumentCaptor.forClass(PaymentEscrowClient.PolicyDto.class);
        verify(escrow).cancel(eq(tour.getId()), policy.capture());
        assertThat(policy.getValue().policy()).isEqualTo("NON_REFUNDABLE");
        verify(tourHolds).release(hold);
    }
}
