package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.client.CarHoldClient;
import com.waylo.packagebookingservice.client.CarRentalPickupClient;
import com.waylo.packagebookingservice.domain.Order;
import com.waylo.packagebookingservice.domain.OrderItem;
import com.waylo.packagebookingservice.domain.OrderItemVertical;
import com.waylo.packagebookingservice.domain.Voucher;
import com.waylo.packagebookingservice.domain.VoucherStatus;
import com.waylo.packagebookingservice.event.OrderEventPublisher;
import com.waylo.packagebookingservice.exception.BusinessRuleException;
import com.waylo.packagebookingservice.repository.CarReturnItemRepository;
import com.waylo.packagebookingservice.repository.OrderRepository;
import com.waylo.packagebookingservice.repository.VoucherRepository;
import org.junit.jupiter.api.AfterEach;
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
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** s2-3 #ef3c41d0: pickup stored in car-rental-service, the scan's transaction rolled back. */
class CarHandoverReconcileServiceTest {

    private final CarReturnItemRepository items = mock(CarReturnItemRepository.class);
    private final OrderRepository orders = mock(OrderRepository.class);
    private final com.waylo.packagebookingservice.client.PaymentEscrowClient payment =
            mock(com.waylo.packagebookingservice.client.PaymentEscrowClient.class);
    private final OrderEventPublisher events = mock(OrderEventPublisher.class);
    private final VoucherRepository vouchers = mock(VoucherRepository.class);
    private final CarRentalPickupClient cars = mock(CarRentalPickupClient.class);
    private final Clock clock = Clock.fixed(Instant.parse("2027-01-01T08:00:00Z"), ZoneOffset.UTC);
    private final PlatformTransactionManager txm = new PlatformTransactionManager() {
        public TransactionStatus getTransaction(TransactionDefinition d) { return new SimpleTransactionStatus(); }
        public void commit(TransactionStatus s) { }
        public void rollback(TransactionStatus s) { }
    };
    private final Instant handedOver = Instant.parse("2027-01-01T04:34:09Z");
    private OrderItem item;
    private Voucher voucher;
    private RentalReturnReleaseService releases;
    private CarHandoverReconcileService job;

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
        item.setUnitAmount(new BigDecimal("1200.01"));
        item.setQuantity(1);
        item.setCurrency("TRY");
        voucher = new Voucher();
        voucher.setStatus(VoucherStatus.ACTIVE); // rolled back with the scan
        when(vouchers.findByOrderItemId(item.getId())).thenReturn(Optional.of(voucher));
        when(orders.findById(order.getId())).thenReturn(Optional.of(order));
        when(items.findCarByRental(item.getFulfillmentRef())).thenReturn(List.of(item));
        when(items.findByIdForUpdate(item.getId())).thenReturn(Optional.of(item));
        when(items.findNotPickedUpBetween(any(), any())).thenAnswer(a -> item.getPickedUpAt() == null ? List.of(item) : List.of());
        releases = new RentalReturnReleaseService(items, orders, payment, events, vouchers, txm, clock);
        job = new CarHandoverReconcileService(items, cars, releases, clock);
    }

    @AfterEach
    void clearGuard() { CarPickupGuard.remote = null; }

    private void carRental(Instant returnedAt) {
        when(cars.state(item.getFulfillmentRef())).thenReturn(new CarHoldClient.Envelope<>(true,
                new CarRentalPickupClient.RentalStateDto(item.getFulfillmentRef(), "CONFIRMED", handedOver, returnedAt), null));
    }

    @Test
    void theJobRepairsThePickupOnceAndRunningItTwiceChangesNothing() {
        carRental(null);
        assertThat(job.run()).isEqualTo(1);
        assertThat(item.getPickedUpAt()).isEqualTo(handedOver);
        assertThat(job.run()).isZero();
        verifyNoInteractions(payment);
    }

    @Test
    void aReturnRecordedWithoutThePickupInTheOrderReleasesTheMoneyOnce() {
        item.setReturnRecordedAt(Instant.parse("2027-01-01T04:35:35Z")); // the state of #ef3c41d0
        carRental(Instant.parse("2027-01-01T04:34:00Z"));
        assertThat(job.run()).isEqualTo(1);
        assertThat(job.run()).isZero();
        verify(payment, times(1)).release(item.getId());
        assertThat(item.getReturnReleasedAt()).isNotNull();
    }

    @Test
    void aLegacyScannedItemIsLeftAlone() {
        voucher.setStatus(VoucherStatus.REDEEMED);
        carRental(Instant.parse("2027-01-01T04:34:00Z"));
        assertThat(job.run()).isZero();
        assertThat(item.getPickedUpAt()).isNull();
        verifyNoInteractions(payment);
    }

    @Test
    void carRentalDownStopsTheRunWithoutChanges() {
        when(cars.state(any())).thenThrow(new RuntimeException("down"));
        assertThat(job.run()).isZero();
        assertThat(item.getPickedUpAt()).isNull();
    }

    @Test
    void aCancelInTheWindowIsRefusedAndCarRentalDownRefusesToo() {
        new CarRemotePickupCheck(cars);
        carRental(null);
        assertThatThrownBy(() -> CarPickupGuard.requireNotPickedUp(List.of(item)))
                .isInstanceOf(BusinessRuleException.class).hasMessageContaining("iptal edilemez");
        reset(cars);
        when(cars.state(any())).thenThrow(new RuntimeException("down"));
        assertThatThrownBy(() -> CarPickupGuard.requireNotPickedUp(List.of(item)))
                .isInstanceOf(BusinessRuleException.class).hasMessage(CarPickupGuard.UNAVAILABLE_TEXT);
        reset(cars);
        when(cars.state(any())).thenReturn(new CarHoldClient.Envelope<>(true,
                new CarRentalPickupClient.RentalStateDto(item.getFulfillmentRef(), "CONFIRMED", null, null), null));
        CarPickupGuard.requireNotPickedUp(List.of(item)); // not out: the cancel goes on
    }
}
