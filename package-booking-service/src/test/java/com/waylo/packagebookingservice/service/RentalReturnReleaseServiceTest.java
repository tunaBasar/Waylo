package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.client.PaymentEscrowClient;
import com.waylo.packagebookingservice.domain.Order;
import com.waylo.packagebookingservice.domain.OrderItem;
import com.waylo.packagebookingservice.domain.OrderItemVertical;
import com.waylo.packagebookingservice.event.CarRentalReturnedEvent;
import com.waylo.packagebookingservice.event.OrderEventPublisher;
import com.waylo.packagebookingservice.listener.CarReturnListenerAccess;
import com.waylo.packagebookingservice.repository.CarReturnItemRepository;
import com.waylo.packagebookingservice.repository.OrderRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.support.SimpleTransactionStatus;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/**
 * DECISIONS-3112 1.4 / 1.8: the return record opens the money exactly once, also when the event comes twice, during a
 * payment outage, or for an item whose money opened at a scan before the change. The fake transaction manager restores the
 * item stamps on rollback, like the database would.
 */
class RentalReturnReleaseServiceTest {

    private final CarReturnItemRepository items = mock(CarReturnItemRepository.class);
    private final OrderRepository orders = mock(OrderRepository.class);
    private final PaymentEscrowClient payment = mock(PaymentEscrowClient.class);
    private final OrderEventPublisher events = mock(OrderEventPublisher.class);
    private final com.waylo.packagebookingservice.repository.VoucherRepository vouchers =
            mock(com.waylo.packagebookingservice.repository.VoucherRepository.class);
    private final Clock clock = Clock.fixed(Instant.parse("2027-03-10T12:00:00Z"), ZoneOffset.UTC);
    private OrderItem item;
    private Instant[] snapshot;
    private RentalReturnReleaseService service;

    private final PlatformTransactionManager txm = new PlatformTransactionManager() {
        public TransactionStatus getTransaction(TransactionDefinition d) {
            snapshot = new Instant[] {item.getReturnRecordedAt(), item.getReturnReleasedAt()};
            return new SimpleTransactionStatus();
        }
        public void commit(TransactionStatus s) { }
        public void rollback(TransactionStatus s) {
            item.setReturnRecordedAt(snapshot[0]);
            item.setReturnReleasedAt(snapshot[1]);
        }
    };

    @BeforeEach
    void setUp() {
        Order order = new Order();
        order.setId(UUID.randomUUID());
        order.setCustomerId(UUID.randomUUID());
        item = new OrderItem();
        item.setId(UUID.randomUUID());
        item.setOrderId(order.getId());
        item.setVertical(OrderItemVertical.CAR);
        item.setFulfillmentRef(UUID.randomUUID());
        item.setUnitAmount(new BigDecimal("3000.00"));
        item.setNetAmount(new BigDecimal("2700.00"));
        item.setQuantity(1);
        item.setCurrency("TRY");
        item.setPickedUpAt(Instant.parse("2027-03-07T09:00:00Z"));
        when(orders.findById(order.getId())).thenReturn(Optional.of(order));
        when(items.findCarByRental(item.getFulfillmentRef())).thenReturn(List.of(item));
        when(items.findByIdForUpdate(item.getId())).thenReturn(Optional.of(item));
        when(items.findReleaseDue()).thenAnswer(i -> item.getPickedUpAt() != null && item.getReturnRecordedAt() != null
                && item.getReturnReleasedAt() == null ? List.of(item.getId()) : List.of());
        service = new RentalReturnReleaseService(items, orders, payment, events, vouchers, txm, clock);
    }

    private CarRentalReturnedEvent event(int version) {
        return new CarRentalReturnedEvent(item.getFulfillmentRef(), version, item.getPickedUpAt());
    }

    @Test
    void returnReleasesOnceAndSendsTheLoyaltyEventOnce() {
        CarReturnListenerAccess.handle(service, event(1));
        CarReturnListenerAccess.handle(service, event(1)); // redelivery
        CarReturnListenerAccess.handle(service, event(2)); // correction
        assertThat(service.releaseDue()).isZero();
        verify(payment, times(1)).release(item.getId());
        verify(events, times(1)).publishOrderItemRedeemed(argThat(e -> e.getOrderItemId().equals(item.getId())));
        assertThat(item.getReturnRecordedAt()).isEqualTo(clock.instant());
        assertThat(item.getReturnReleasedAt()).isEqualTo(clock.instant());
    }

    private void voucher(com.waylo.packagebookingservice.domain.VoucherStatus status) {
        com.waylo.packagebookingservice.domain.Voucher v = new com.waylo.packagebookingservice.domain.Voucher();
        v.setStatus(status);
        when(vouchers.findByOrderItemId(item.getId())).thenReturn(Optional.of(v));
    }

    /** s2-3 #ef3c41d0: car handed over in car-rental-service, the scan's transaction lost; the return still opens the money. */
    @Test
    void aHandoverWhoseScanWasLostIsReleasedWithThePickupOfTheRental() {
        Instant handedOver = item.getPickedUpAt();
        item.setPickedUpAt(null);
        voucher(com.waylo.packagebookingservice.domain.VoucherStatus.ACTIVE);
        CarReturnListenerAccess.handle(service, new CarRentalReturnedEvent(item.getFulfillmentRef(), 1, handedOver));
        assertThat(item.getPickedUpAt()).isEqualTo(handedOver);
        verify(payment, times(1)).release(item.getId());
        assertThat(CarReturnStatusService.moneyState(item)).isEqualTo(CarReturnStatusService.MoneyState.RELEASED);
    }

    /** An item scanned before the change (voucher REDEEMED, money released at the scan) is not released a second time. */
    @Test
    void aLegacyScannedItemIsNotReleasedAgain() {
        Instant handedOver = item.getPickedUpAt();
        item.setPickedUpAt(null);
        voucher(com.waylo.packagebookingservice.domain.VoucherStatus.REDEEMED);
        CarReturnListenerAccess.handle(service, new CarRentalReturnedEvent(item.getFulfillmentRef(), 1, handedOver));
        assertThat(item.getPickedUpAt()).isNull();
        assertThat(item.getReturnRecordedAt()).isNotNull();
        verifyNoInteractions(payment, events);
    }

    @Test
    void paymentOutageKeepsItReleasingAndTheJobOpensItLaterOnce() {
        when(payment.release(any())).thenThrow(new RuntimeException("payment down")).thenReturn(null);
        CarReturnListenerAccess.handle(service, event(1));
        assertThat(item.getReturnRecordedAt()).isNotNull();
        assertThat(item.getReturnReleasedAt()).isNull(); // "Para açılıyor"
        assertThat(CarReturnStatusService.moneyState(item)).isEqualTo(CarReturnStatusService.MoneyState.RELEASING);
        verifyNoInteractions(events);

        assertThat(service.releaseDue()).isEqualTo(1);
        assertThat(service.releaseDue()).isZero();
        verify(payment, times(2)).release(item.getId());
        verify(events, times(1)).publishOrderItemRedeemed(any());
        assertThat(CarReturnStatusService.moneyState(item)).isEqualTo(CarReturnStatusService.MoneyState.RELEASED);
    }

    @Test
    void aRefundedItemFirstDoesNotBlockTheNextOne() {
        OrderItem healthy = new OrderItem();
        healthy.setId(UUID.randomUUID());
        healthy.setOrderId(item.getOrderId());
        healthy.setVertical(OrderItemVertical.CAR);
        healthy.setUnitAmount(new BigDecimal("1000.00"));
        healthy.setQuantity(1);
        healthy.setCurrency("TRY");
        healthy.setPickedUpAt(item.getPickedUpAt());
        healthy.setReturnRecordedAt(clock.instant());
        item.setReturnRecordedAt(clock.instant());
        when(items.findByIdForUpdate(healthy.getId())).thenReturn(Optional.of(healthy));
        when(items.findReleaseDue()).thenReturn(List.of(item.getId(), healthy.getId()));
        when(payment.release(item.getId())).thenThrow(new com.waylo.packagebookingservice.exception.BusinessRuleException(
                "ESCROW_ALREADY_REFUNDED", "refunded by staff"));

        assertThat(service.releaseDue()).isEqualTo(1);
        assertThat(healthy.getReturnReleasedAt()).isNotNull();
        assertThat(item.getReturnReleaseBlocked()).isEqualTo("ESCROW_ALREADY_REFUNDED");
        assertThat(CarReturnStatusService.moneyState(item)).isEqualTo(CarReturnStatusService.MoneyState.REFUNDED);
        verify(events, times(1)).publishOrderItemRedeemed(argThat(e -> e.getOrderItemId().equals(healthy.getId())));
        // never tried again
        assertThat(service.release(item.getId())).isFalse();
        verify(payment, times(1)).release(item.getId());
    }

    @Test
    void a404IsRetriedAnd409IsFinal() {
        item.setReturnRecordedAt(clock.instant());
        when(payment.release(item.getId()))
                .thenThrow(new com.waylo.packagebookingservice.exception.PaymentUnavailableException("Payment service returned HTTP 404"));
        assertThat(service.releaseDue()).isZero();
        assertThat(item.getReturnReleaseBlocked()).isNull(); // our fault (deploy, key): tried again after a pause
        service = new RentalReturnReleaseService(items, orders, payment, events, vouchers, txm, clock); // pause over
        doThrow(new com.waylo.packagebookingservice.exception.PaymentUnavailableException("Payment service returned HTTP 409"))
                .when(payment).release(item.getId());
        assertThat(service.releaseDue()).isZero();
        assertThat(item.getReturnReleaseBlocked()).isEqualTo("PAYMENT_CONFLICT");
        verifyNoInteractions(events);
    }

    @Test
    void a404ItemFirstDoesNotBlockTheNextOneAndPausesGrowing() {
        OrderItem healthy = new OrderItem();
        healthy.setId(UUID.randomUUID());
        healthy.setOrderId(item.getOrderId());
        healthy.setVertical(OrderItemVertical.CAR);
        healthy.setUnitAmount(new BigDecimal("1000.00"));
        healthy.setQuantity(1);
        healthy.setCurrency("TRY");
        healthy.setPickedUpAt(item.getPickedUpAt());
        healthy.setReturnRecordedAt(clock.instant());
        item.setReturnRecordedAt(clock.instant());
        when(items.findByIdForUpdate(healthy.getId())).thenReturn(Optional.of(healthy));
        when(items.findReleaseDue()).thenReturn(List.of(item.getId(), healthy.getId()));
        when(payment.release(item.getId()))
                .thenThrow(new com.waylo.packagebookingservice.exception.PaymentUnavailableException("Payment service returned HTTP 404"));

        assertThat(service.releaseDue()).isEqualTo(1);
        assertThat(healthy.getReturnReleasedAt()).isNotNull();
        assertThat(item.getReturnReleaseBlocked()).isNull();
        service.releaseDue(); // still paused: no second call this minute
        verify(payment, times(1)).release(item.getId());
        assertThat(RentalReturnReleaseService.pause(0)).hasSeconds(30);
        assertThat(RentalReturnReleaseService.pause(3)).hasSeconds(240);
        assertThat(RentalReturnReleaseService.pause(20)).hasMinutes(30);
    }

    @Test
    void a5xxStopsTheRun() {
        OrderItem second = new OrderItem();
        second.setId(UUID.randomUUID());
        item.setReturnRecordedAt(clock.instant());
        when(items.findReleaseDue()).thenReturn(List.of(item.getId(), second.getId()));
        when(payment.release(item.getId()))
                .thenThrow(new com.waylo.packagebookingservice.exception.PaymentUnavailableException("Payment service returned HTTP 503"));
        assertThat(service.releaseDue()).isZero();
        verify(items, never()).findByIdForUpdate(second.getId());
    }

    @Test
    void anOutageStopsTheRun() {
        OrderItem second = new OrderItem();
        second.setId(UUID.randomUUID());
        item.setReturnRecordedAt(clock.instant());
        when(items.findReleaseDue()).thenReturn(List.of(item.getId(), second.getId()));
        when(payment.release(item.getId())).thenThrow(new com.waylo.packagebookingservice.exception.PaymentUnavailableException("503"));
        assertThat(service.releaseDue()).isZero();
        verify(items, never()).findByIdForUpdate(second.getId());
        assertThat(item.getReturnReleaseBlocked()).isNull();
    }

    @Test
    void anItemScannedBeforeTheChangeIsNotReleasedAgain() {
        item.setPickedUpAt(null); // its escrow was released at the scan
        CarReturnListenerAccess.handle(service, event(1));
        assertThat(item.getReturnRecordedAt()).isNotNull();
        assertThat(service.releaseDue()).isZero();
        assertThat(service.release(item.getId())).isFalse();
        verifyNoInteractions(payment, events);
    }

    @Test
    void aCancelledItemIsNeverReleased() {
        item.setCancelOutcome("REFUND");
        CarReturnListenerAccess.handle(service, event(1));
        assertThat(service.release(item.getId())).isFalse();
        verifyNoInteractions(payment);
    }

    @Test
    void anUnknownRentalIsIgnored() {
        CarReturnListenerAccess.handle(service, new CarRentalReturnedEvent(UUID.randomUUID(), 1, null));
        verifyNoInteractions(payment, events);
    }
}
