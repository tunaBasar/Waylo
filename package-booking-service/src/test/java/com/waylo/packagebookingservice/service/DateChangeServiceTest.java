package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.client.PaymentEscrowClient;
import com.waylo.packagebookingservice.domain.DateChange;
import com.waylo.packagebookingservice.domain.Order;
import com.waylo.packagebookingservice.domain.OrderItem;
import com.waylo.packagebookingservice.domain.OrderItemVertical;
import com.waylo.packagebookingservice.domain.OrderStatus;
import com.waylo.packagebookingservice.exception.SplitException;
import com.waylo.packagebookingservice.repository.DateChangeRepository;
import com.waylo.packagebookingservice.repository.OrderItemRepository;
import com.waylo.packagebookingservice.repository.OrderRepository;
import com.waylo.packagebookingservice.repository.OrderSplitRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class DateChangeServiceTest {

    private final OrderRepository orders = mock(OrderRepository.class);
    private final OrderItemRepository items = mock(OrderItemRepository.class);
    private final OrderSplitRepository splits = mock(OrderSplitRepository.class);
    private final DateChangeRepository changes = mock(DateChangeRepository.class);
    private final PaymentEscrowClient escrow = mock(PaymentEscrowClient.class);
    private final OrderService orderService = mock(OrderService.class);
    private final DateChangeService service = new DateChangeService(orders, items, splits, changes, escrow, orderService,
            Clock.fixed(Instant.parse("2027-01-05T09:00:00Z"), ZoneOffset.UTC));
    private final UUID me = UUID.randomUUID();
    private final UUID hotelOrg = UUID.randomUUID();
    private Order oldOrder, newOrder;
    private OrderItem oldItem, newItem;
    private final List<DateChange> store = new ArrayList<>();

    private static Order order(UUID customer, OrderStatus s) {
        Order o = new Order();
        o.setId(UUID.randomUUID());
        o.setCustomerId(customer);
        o.setStatus(s);
        o.setTotalAmount(new BigDecimal("3000.00"));
        return o;
    }

    private OrderItem hotel(Order o, String checkIn) {
        OrderItem i = new OrderItem();
        i.setId(UUID.randomUUID());
        i.setOrderId(o.getId());
        i.setVertical(OrderItemVertical.HOTEL);
        i.setSupplierOrganizationId(hotelOrg);
        i.setCheckIn(LocalDate.parse(checkIn));
        i.setCheckOut(LocalDate.parse(checkIn).plusDays(2));
        return i;
    }

    private void quote(String outcome, String charged, String refund) {
        when(escrow.preview(any(), any())).thenReturn(new PaymentEscrowClient.Envelope<>(true,
                new PaymentEscrowClient.CancellationDto(oldItem.getId(), outcome, true, null, new BigDecimal(charged),
                        refund == null ? null : new BigDecimal(refund), null, null, "TRY", "HELD"), null));
    }

    @BeforeEach
    void setUp() {
        oldOrder = order(me, OrderStatus.CONFIRMED);
        newOrder = order(me, OrderStatus.PENDING);
        oldItem = hotel(oldOrder, "2027-02-10");
        newItem = hotel(newOrder, "2027-03-10");
        when(orders.findById(oldOrder.getId())).thenReturn(Optional.of(oldOrder));
        when(orders.findById(newOrder.getId())).thenReturn(Optional.of(newOrder));
        when(items.findById(oldItem.getId())).thenReturn(Optional.of(oldItem));
        when(items.findByOrderId(newOrder.getId())).thenReturn(List.of(newItem));
        when(splits.existsById(any())).thenReturn(false);
        when(changes.save(any())).thenAnswer(a -> { DateChange c = a.getArgument(0); if (!store.contains(c)) store.add(c); return c; });
        when(changes.findById(any())).thenAnswer(a -> store.stream().filter(c -> c.getId().equals(a.getArgument(0))).findFirst());
        when(changes.findFirstByOldItemIdAndStatus(any(), any())).thenAnswer(a -> store.stream()
                .filter(c -> c.getOldItemId().equals(a.getArgument(0)) && c.getStatus() == a.getArgument(1)).findFirst());
        quote("REFUND", "3000.00", "3000.00");
    }

    @Test
    void free_hotel_item_starts_and_completes_only_after_the_new_order_is_paid() {
        var o = service.options(me, oldOrder.getId(), oldItem.getId());
        assertThat(o.eligible()).isTrue();
        assertThat(o.refund()).isEqualByComparingTo("3000.00");
        var c = service.start(me, oldOrder.getId(), oldItem.getId(), newOrder.getId());
        assertThatThrownBy(() -> service.complete(me, c.id(), new BigDecimal("3000.00")))
                .hasFieldOrPropertyWithValue("code", "DATE_CHANGE_NOT_PAID");
        verify(orderService, never()).itemCancel(any(), any(), any());
        newOrder.setStatus(OrderStatus.CONFIRMED);
        assertThat(service.complete(me, c.id(), new BigDecimal("3000.00")).status()).isEqualTo("DONE");
        verify(orderService).itemCancel(me, oldOrder.getId(), oldItem.getId());
    }

    @Test
    void a_cost_after_the_deadline_needs_the_exact_amount_the_customer_saw() {
        var c = service.start(me, oldOrder.getId(), oldItem.getId(), newOrder.getId());
        newOrder.setStatus(OrderStatus.CONFIRMED);
        quote("REFUND", "3000.00", "1500.00");
        assertThatThrownBy(() -> service.complete(me, c.id(), null)).hasFieldOrPropertyWithValue("code", "DATE_CHANGE_COST_CHANGED");
        assertThatThrownBy(() -> service.complete(me, c.id(), new BigDecimal("3000.00"))).hasFieldOrPropertyWithValue("code", "DATE_CHANGE_COST_CHANGED");
        verify(orderService, never()).itemCancel(any(), any(), any());
        assertThat(service.complete(me, c.id(), new BigDecimal("1500.00")).status()).isEqualTo("DONE");
    }

    @Test
    void flights_split_started_and_other_hotels_are_refused() {
        oldItem.setVertical(OrderItemVertical.FLIGHT);
        assertThat(service.options(me, oldOrder.getId(), oldItem.getId()).reason()).isEqualTo("FLIGHT_OR_TOUR");
        oldItem.setVertical(OrderItemVertical.HOTEL);
        when(splits.existsById(oldOrder.getId())).thenReturn(true);
        assertThat(service.options(me, oldOrder.getId(), oldItem.getId()).reason()).isEqualTo("SPLIT");
        when(splits.existsById(oldOrder.getId())).thenReturn(false);
        oldItem.setCheckIn(LocalDate.parse("2027-01-04"));
        assertThat(service.options(me, oldOrder.getId(), oldItem.getId()).reason()).isEqualTo("STARTED");
        oldItem.setCheckIn(LocalDate.parse("2027-02-10"));
        newItem.setSupplierOrganizationId(UUID.randomUUID());
        assertThatThrownBy(() -> service.start(me, oldOrder.getId(), oldItem.getId(), newOrder.getId()))
                .hasFieldOrPropertyWithValue("code", "DATE_CHANGE_NEW_ORDER");
    }

    @Test
    void keep_closes_without_cancelling() {
        var c = service.start(me, oldOrder.getId(), oldItem.getId(), newOrder.getId());
        assertThat(service.keep(me, c.id()).status()).isEqualTo("KEPT");
        verify(orderService, never()).itemCancel(any(), any(), any());
    }
}
