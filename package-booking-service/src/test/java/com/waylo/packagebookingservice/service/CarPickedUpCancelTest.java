package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.client.CarHoldClient;
import com.waylo.packagebookingservice.client.CheckinClient;
import com.waylo.packagebookingservice.client.PaymentEscrowClient;
import com.waylo.packagebookingservice.domain.Order;
import com.waylo.packagebookingservice.domain.OrderItem;
import com.waylo.packagebookingservice.domain.OrderItemVertical;
import com.waylo.packagebookingservice.domain.OrderStatus;
import com.waylo.packagebookingservice.domain.Voucher;
import com.waylo.packagebookingservice.domain.VoucherStatus;
import com.waylo.packagebookingservice.exception.BusinessRuleException;
import com.waylo.packagebookingservice.repository.OrderItemRepository;
import com.waylo.packagebookingservice.repository.OrderRepository;
import com.waylo.packagebookingservice.repository.VoucherRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.support.SimpleTransactionStatus;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

/**
 * DECISIONS-3112 1.2: after the pickup scan the escrow stays HELD (payment would say "cancellable"), so every cancel path
 * must refuse a picked up car itself with 422 RENTAL_PICKED_UP. One test per path, and the escrow is never touched.
 */
class CarPickedUpCancelTest {

    private final UUID customerId = UUID.randomUUID();
    private final UUID orderId = UUID.randomUUID();
    private OrderRepository orderRepository;
    private OrderItemRepository itemRepository;
    private PaymentEscrowClient escrow;
    private CarHoldClient carHolds;
    private VoucherService vouchers;
    private OrderServiceImpl service;
    private Order order;
    private OrderItem car;

    @BeforeEach
    void setUp() {
        orderRepository = mock(OrderRepository.class);
        itemRepository = mock(OrderItemRepository.class);
        escrow = mock(PaymentEscrowClient.class);
        carHolds = mock(CarHoldClient.class);
        vouchers = mock(VoucherService.class);
        service = new OrderServiceImpl(orderRepository, itemRepository,
                mock(com.waylo.packagebookingservice.event.OrderEventPublisher.class),
                mock(com.waylo.packagebookingservice.client.HotelHoldClient.class), carHolds,
                mock(com.waylo.packagebookingservice.client.BusHoldClient.class),
                mock(com.waylo.packagebookingservice.client.FlightHoldClient.class),
                UUID.randomUUID().toString(), escrow, vouchers,
                new PricingApplier(mock(com.waylo.packagebookingservice.client.PricingClient.class)),
                new CancellationPolicyResolver("", "", "", "", "FREE_UNTIL", "24"),
                mock(com.waylo.packagebookingservice.repository.OrderSplitRepository.class),
                mock(com.waylo.packagebookingservice.repository.OrderSplitShareRepository.class),
                mock(com.waylo.packagebookingservice.client.CrmClient.class), mock(CheckinClient.class));
        order = new Order();
        order.setId(orderId);
        order.setCustomerId(customerId);
        order.setCurrency("TRY");
        order.setStatus(OrderStatus.CONFIRMED);
        order.setTotalAmount(new BigDecimal("3000.00"));
        when(orderRepository.findById(orderId)).thenReturn(Optional.of(order));
        when(orderRepository.saveAndFlush(any(Order.class))).thenAnswer(i -> i.getArgument(0));
        car = new OrderItem();
        car.setId(UUID.randomUUID());
        car.setOrderId(orderId);
        car.setVertical(OrderItemVertical.CAR);
        car.setFulfillmentRef(UUID.randomUUID());
        car.setDescription("Fiat Egea");
        car.setUnitAmount(new BigDecimal("3000.00"));
        car.setQuantity(1);
        car.setPickupAt(LocalDateTime.now().minusHours(2));
        car.setReturnAt(LocalDateTime.now().plusDays(2));
        car.setPickedUpAt(Instant.now().minusSeconds(3600));
        when(itemRepository.findByOrderId(orderId)).thenReturn(List.of(car));
        when(itemRepository.findById(car.getId())).thenReturn(Optional.of(car));
        // the escrow is still HELD: payment alone would allow the cancel
        var held = new PaymentEscrowClient.CancellationDto(car.getId(), "REFUND", true, null, new BigDecimal("3000.00"),
                new BigDecimal("3000.00"), BigDecimal.ZERO, BigDecimal.ZERO, "TRY", "HELD");
        when(escrow.preview(eq(car.getId()), any())).thenReturn(new PaymentEscrowClient.Envelope<>(true, held, null));
        when(escrow.cancel(eq(car.getId()), any())).thenReturn(new PaymentEscrowClient.Envelope<>(true, held, null));
    }

    private static void pickedUp(org.assertj.core.api.ThrowableAssert.ThrowingCallable call) {
        assertThatThrownBy(call).isInstanceOfSatisfying(BusinessRuleException.class, e -> {
            assertThat(e.getRuleCode()).isEqualTo("RENTAL_PICKED_UP");
            assertThat(e.getMessage()).isEqualTo("Araç teslim alındı, kiralama iptal edilemez.");
        });
    }

    @Test
    void orderCancelRefuses() {
        pickedUp(() -> service.cancel(customerId, orderId, null));
        verify(escrow, never()).cancel(any(), any());
        verifyNoInteractions(carHolds);
        assertThat(order.getStatus()).isEqualTo(OrderStatus.CONFIRMED);
    }

    @Test
    void itemCancelRefuses() {
        pickedUp(() -> service.itemCancel(customerId, orderId, car.getId()));
        verify(escrow, never()).cancel(any(), any());
        verifyNoInteractions(carHolds);
        verify(vouchers, never()).voidForItem(any());
    }

    @Test
    void itemCancelQuoteRefuses() {
        pickedUp(() -> service.itemCancelQuote(customerId, orderId, car.getId()));
    }

    @Test
    void cancellationPreviewIsBlockedWithNoRefund() {
        var p = service.cancellationPreview(customerId, orderId);
        assertThat(p.cancellable()).isFalse();
        assertThat(p.blockedReason()).isEqualTo("RENTAL_PICKED_UP");
        assertThat(p.totalRefund()).isEqualByComparingTo("0");
        verify(escrow, never()).cancel(any(), any());
    }

    @Test
    void aCarNotPickedUpCanStillBeCancelled() {
        car.setPickedUpAt(null);
        service.itemCancel(customerId, orderId, car.getId());
        verify(escrow).cancel(eq(car.getId()), any());
        verify(carHolds).release(car.getFulfillmentRef());
    }

    // ---- no-show job (a picked up rental is never a no-show)

    @Test
    void noShowJobSkipsAPickedUpCar() {
        VoucherRepository voucherRepo = mock(VoucherRepository.class);
        Voucher v = new Voucher();
        v.setId(UUID.randomUUID());
        v.setOrderItemId(car.getId());
        v.setStatus(VoucherStatus.ACTIVE); // even if the voucher row had stayed ACTIVE
        v.setValidUntil(Instant.now().minusSeconds(60));
        when(voucherRepo.findTop200ByStatusAndValidUntilBeforeOrderByValidUntilAsc(any(), any())).thenReturn(List.of(v));
        when(voucherRepo.findByIdForUpdate(v.getId())).thenReturn(Optional.of(v));
        PlatformTransactionManager txm = new PlatformTransactionManager() {
            public TransactionStatus getTransaction(TransactionDefinition d) { return new SimpleTransactionStatus(); }
            public void commit(TransactionStatus s) { }
            public void rollback(TransactionStatus s) { }
        };
        NoShowService noShow = new NoShowService(voucherRepo, itemRepository, escrow, txm);
        assertThat(noShow.settleExpired(Instant.now())).isZero();
        verify(escrow, never()).noShow(any());
        assertThat(car.getCancelOutcome()).isNull();
    }
}
