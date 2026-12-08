package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.client.CheckinClient;
import com.waylo.packagebookingservice.domain.Order;
import com.waylo.packagebookingservice.domain.OrderItem;
import com.waylo.packagebookingservice.domain.OrderItemVertical;
import com.waylo.packagebookingservice.domain.OrderStatus;
import com.waylo.packagebookingservice.event.OrderEventPublisher;
import com.waylo.packagebookingservice.exception.CheckinStateException;
import com.waylo.packagebookingservice.repository.OrderItemRepository;
import com.waylo.packagebookingservice.repository.OrderRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/** D67-D71: a paid order with a checked-in flight is not cancellable (409 CHECKED_IN_NOT_CANCELLABLE). */
class CancelAfterCheckinTest {

    private final UUID customerId = UUID.randomUUID();
    private final UUID orderId = UUID.randomUUID();
    private OrderRepository orderRepository;
    private OrderItemRepository orderItemRepository;
    private com.waylo.packagebookingservice.client.PaymentEscrowClient escrow;
    private CheckinClient checkinClient;
    private OrderServiceImpl service;

    @BeforeEach
    void setUp() {
        orderRepository = mock(OrderRepository.class);
        orderItemRepository = mock(OrderItemRepository.class);
        escrow = mock(com.waylo.packagebookingservice.client.PaymentEscrowClient.class);
        checkinClient = mock(CheckinClient.class);
        service = new OrderServiceImpl(orderRepository, orderItemRepository, mock(OrderEventPublisher.class),
                mock(com.waylo.packagebookingservice.client.HotelHoldClient.class), mock(com.waylo.packagebookingservice.client.CarHoldClient.class),
                mock(com.waylo.packagebookingservice.client.BusHoldClient.class), mock(com.waylo.packagebookingservice.client.FlightHoldClient.class),
                UUID.randomUUID().toString(), escrow, mock(VoucherService.class),
                new PricingApplier(mock(com.waylo.packagebookingservice.client.PricingClient.class)),
                new CancellationPolicyResolver("", "", "", "", "FREE_UNTIL", "24"),
                mock(com.waylo.packagebookingservice.repository.OrderSplitRepository.class),
                mock(com.waylo.packagebookingservice.repository.OrderSplitShareRepository.class),
                mock(com.waylo.packagebookingservice.client.CrmClient.class), checkinClient);
        Order order = new Order();
        order.setId(orderId);
        order.setCustomerId(customerId);
        order.setCurrency("TRY");
        order.setStatus(OrderStatus.CONFIRMED);
        order.setTotalAmount(new BigDecimal("1500.00"));
        order.setVersion(1L);
        when(orderRepository.findById(orderId)).thenReturn(Optional.of(order));
    }

    private OrderItem item(OrderItemVertical v) {
        OrderItem i = new OrderItem();
        i.setId(UUID.randomUUID());
        i.setVertical(v);
        return i;
    }

    @Test
    void checkedInFlight_cancelIs409WithTurkishText_andNothingIsRefunded() {
        when(orderItemRepository.findByOrderId(orderId)).thenReturn(List.of(item(OrderItemVertical.FLIGHT)));
        when(checkinClient.orderCheckedIn(orderId)).thenReturn(new CheckinClient.OrderCheckedIn(true));

        assertThatThrownBy(() -> service.cancel(customerId, orderId, null))
                .isInstanceOfSatisfying(CheckinStateException.class, e -> {
                    assertThat(e.getCode()).isEqualTo("CHECKED_IN_NOT_CANCELLABLE");
                    assertThat(e.getStatus()).isEqualTo(HttpStatus.CONFLICT);
                    assertThat(e.getMessage()).isEqualTo("Check-in yapılmış bir uçuş içeren sipariş iptal edilemez.");
                });
        verifyNoInteractions(escrow);
        verify(orderRepository, never()).saveAndFlush(any());
    }

    @Test
    void orderWithoutFlight_doesNotAskCheckinService() {
        when(orderItemRepository.findByOrderId(orderId)).thenReturn(List.of(item(OrderItemVertical.HOTEL)));
        try {
            service.cancel(customerId, orderId, null);
        } catch (RuntimeException ignored) {
            // the rest of the cancel flow is covered elsewhere, only the check-in lookup matters here
        }
        verifyNoInteractions(checkinClient);
    }

    @Test
    void checkinServiceDown_is503_andNothingChanges() {
        when(orderItemRepository.findByOrderId(orderId)).thenReturn(List.of(item(OrderItemVertical.FLIGHT)));
        when(checkinClient.orderCheckedIn(orderId)).thenThrow(new RuntimeException("connection refused"));

        assertThatThrownBy(() -> service.cancel(customerId, orderId, null))
                .isInstanceOfSatisfying(CheckinStateException.class, e -> assertThat(e.getStatus()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE));
        verifyNoInteractions(escrow);
    }
}
