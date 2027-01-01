package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.domain.Order;
import com.waylo.packagebookingservice.domain.OrderItem;
import com.waylo.packagebookingservice.domain.OrderStatus;
import com.waylo.packagebookingservice.repository.OrderItemRepository;
import com.waylo.packagebookingservice.repository.OrderRepository;
import com.waylo.packagebookingservice.repository.OrderSplitRepository;
import com.waylo.packagebookingservice.repository.OrderSplitShareRepository;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

/** D144 1: what is still open of a user before the account is closed (Ece's paid hotel of 20-22 January blocks). */
class OpenBusinessServiceTest {

    static final Instant NOW = Instant.parse("2027-01-01T03:00:00Z");
    final UUID user = UUID.randomUUID();
    final OrderRepository orders = mock(OrderRepository.class);
    final OrderItemRepository items = mock(OrderItemRepository.class);
    final OrderSplitRepository splits = mock(OrderSplitRepository.class);
    final OrderSplitShareRepository shares = mock(OrderSplitShareRepository.class);
    final OrderService orderService = mock(OrderService.class);
    final SplitService splitService = mock(SplitService.class);
    final OpenBusinessService service = new OpenBusinessService(orders, items, splits, shares, orderService, splitService, Clock.fixed(NOW, ZoneOffset.UTC));

    Order order(OrderStatus status) {
        Order o = new Order();
        o.setId(UUID.randomUUID());
        o.setCustomerId(user);
        o.setStatus(status);
        o.setTotalAmount(new BigDecimal("3100.00"));
        o.setCurrency("TRY");
        return o;
    }

    OrderItem hotel(Order o, LocalDate in, LocalDate out) {
        OrderItem i = new OrderItem();
        i.setOrderId(o.getId());
        i.setDescription("Kaleiçi Yat Limanı Pansiyon");
        i.setCheckIn(in);
        i.setCheckOut(out);
        return i;
    }

    @Test
    void aPaidStayAheadBlocks_anUnpaidOrderAndAPastStayDoNot() {
        Order paid = order(OrderStatus.CONFIRMED), pending = order(OrderStatus.PENDING), past = order(OrderStatus.CONFIRMED);
        when(orders.findByCustomerId(user)).thenReturn(List.of(paid, pending, past));
        when(items.findByOrderIdIn(any())).thenReturn(List.of(hotel(paid, LocalDate.of(2027, 1, 20), LocalDate.of(2027, 1, 22)),
                hotel(pending, LocalDate.of(2027, 2, 1), LocalDate.of(2027, 2, 2)), hotel(past, LocalDate.of(2026, 12, 20), LocalDate.of(2026, 12, 22))));
        var b = service.of(user);
        assertThat(b.blocking()).isTrue();
        assertThat(b.paidFuture()).singleElement().satisfies(o -> {
            assertThat(o.orderId()).isEqualTo(paid.getId());
            assertThat(o.items()).containsExactly("Kaleiçi Yat Limanı Pansiyon");
        });
        assertThat(b.unpaid()).singleElement().satisfies(o -> assertThat(o.orderId()).isEqualTo(pending.getId()));
        // blocking: the closing cancels nothing
        service.closeUnpaid(user);
        verifyNoInteractions(orderService);
    }

    @Test
    void aCancelledStayDoesNotBlock_andTheUnpaidOrderIsCancelledAtTheClosing() {
        Order paid = order(OrderStatus.CONFIRMED), pending = order(OrderStatus.PENDING);
        OrderItem cancelled = hotel(paid, LocalDate.of(2027, 1, 20), LocalDate.of(2027, 1, 22));
        cancelled.setCancelOutcome("REFUND");
        when(orders.findByCustomerId(user)).thenReturn(List.of(paid, pending));
        when(items.findByOrderIdIn(any())).thenReturn(List.of(cancelled, hotel(pending, LocalDate.of(2027, 2, 1), LocalDate.of(2027, 2, 2))));
        assertThat(service.of(user).blocking()).isFalse();
        service.closeUnpaid(user);
        verify(orderService).cancel(eq(user), eq(pending.getId()), isNull());
    }

    @Test
    void aRecentRefundIsListedAsAWarning_anOldOneIsNot_andNeitherBlocks() {
        Order cancelled = order(OrderStatus.CANCELLED), old = order(OrderStatus.CANCELLED);
        OrderItem recent = hotel(cancelled, LocalDate.of(2027, 1, 20), LocalDate.of(2027, 1, 22));
        recent.setCancelOutcome("REFUND");
        recent.setRefundAmount(new BigDecimal("1800.00"));
        recent.setCancelledAt(NOW.minus(java.time.Duration.ofDays(3)));
        OrderItem gone = hotel(old, LocalDate.of(2026, 11, 20), LocalDate.of(2026, 11, 22));
        gone.setCancelOutcome("REFUND");
        gone.setRefundAmount(new BigDecimal("900.00"));
        gone.setCancelledAt(NOW.minus(java.time.Duration.ofDays(40)));
        when(orders.findByCustomerId(user)).thenReturn(List.of(cancelled, old));
        when(items.findByOrderIdIn(any())).thenReturn(List.of(recent, gone));

        var b = service.of(user);
        assertThat(b.blocking()).isFalse();
        assertThat(b.refunds()).singleElement().satisfies(r -> {
            assertThat(r.orderId()).isEqualTo(cancelled.getId());
            assertThat(r.amount()).isEqualByComparingTo("1800.00");
        });
    }

    @Test
    void thePaidTripCarriesItsFreeCancelDeadline_z6() {
        Order paid = order(OrderStatus.CONFIRMED), nonRefundable = order(OrderStatus.CONFIRMED);
        OrderItem stay = hotel(paid, LocalDate.of(2027, 1, 20), LocalDate.of(2027, 1, 22));
        stay.setCancelFreeHoursBefore(48);
        when(orders.findByCustomerId(user)).thenReturn(List.of(paid, nonRefundable));
        when(items.findByOrderIdIn(any())).thenReturn(List.of(stay, hotel(nonRefundable, LocalDate.of(2027, 2, 1), LocalDate.of(2027, 2, 2))));
        var b = service.of(user);
        // check-in 20.01 00:00 Istanbul minus 48 hours = 18.01 00:00 Istanbul (17.01 21:00 UTC)
        assertThat(b.paidFuture()).filteredOn(o -> o.orderId().equals(paid.getId())).singleElement()
                .satisfies(o -> assertThat(o.freeCancelUntil()).isEqualTo(Instant.parse("2027-01-17T21:00:00Z")));
        assertThat(b.paidFuture()).filteredOn(o -> o.orderId().equals(nonRefundable.getId())).singleElement()
                .satisfies(o -> assertThat(o.freeCancelUntil()).isNull());
    }
}
