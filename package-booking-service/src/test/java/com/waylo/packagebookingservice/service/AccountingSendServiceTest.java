package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.domain.CustomerInvoiceProfile;
import com.waylo.packagebookingservice.domain.Order;
import com.waylo.packagebookingservice.domain.OrderStatus;
import com.waylo.packagebookingservice.event.OrderEventPublisher;
import com.waylo.packagebookingservice.event.OrderPaidEvent;
import com.waylo.packagebookingservice.exception.BusinessRuleException;
import com.waylo.packagebookingservice.exception.ResourceNotFoundException;
import com.waylo.packagebookingservice.repository.CustomerInvoiceProfileRepository;
import com.waylo.packagebookingservice.repository.OrderItemRepository;
import com.waylo.packagebookingservice.repository.OrderRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.ResultSetExtractor;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class AccountingSendServiceTest {

    private final OrderRepository orders = mock(OrderRepository.class);
    private final OrderItemRepository items = mock(OrderItemRepository.class);
    private final CustomerInvoiceProfileRepository profiles = mock(CustomerInvoiceProfileRepository.class);
    private final OrderServiceImpl orderService = mock(OrderServiceImpl.class);
    private final OrderEventPublisher publisher = mock(OrderEventPublisher.class);
    private final JdbcTemplate jdbc = mock(JdbcTemplate.class);
    private final AccountingSendService service = new AccountingSendService(orders, items, profiles, orderService, publisher, jdbc,
            Clock.fixed(Instant.parse("2027-01-05T09:00:00Z"), ZoneOffset.UTC));
    private final UUID me = UUID.randomUUID();
    private Order order;

    @BeforeEach
    void setUp() {
        order = new Order();
        order.setId(UUID.randomUUID());
        order.setCustomerId(me);
        order.setStatus(OrderStatus.CONFIRMED);
        order.setTotalAmount(new BigDecimal("100.00"));
        order.setPaidAt(Instant.parse("2027-01-04T09:00:00Z"));
        when(orders.findById(order.getId())).thenReturn(Optional.of(order));
        CustomerInvoiceProfile p = new CustomerInvoiceProfile(me);
        p.setAccountingEmail("muhasebe@firma.com.tr");
        when(profiles.findById(me)).thenReturn(Optional.of(p));
        when(items.findByOrderId(any())).thenReturn(List.of());
        when(orderService.paidEvent(any(), any())).thenAnswer(a -> new OrderPaidEvent(order.getId(), me, "TRY", BigDecimal.TEN, List.of()));
        when(jdbc.query(anyString(), any(ResultSetExtractor.class), any())).thenReturn(null);
    }

    @Test
    void sends_the_document_to_the_stored_address_only() {
        when(jdbc.queryForObject(anyString(), eq(Integer.class), any(), any())).thenReturn(2);
        var r = service.send(me, order.getId());
        assertThat(r.sentTo()).isEqualTo("mu***@firma.com.tr");
        assertThat(r.sentToday()).isEqualTo(3);
        ArgumentCaptor<OrderPaidEvent> ev = ArgumentCaptor.forClass(OrderPaidEvent.class);
        verify(publisher).publishOrderPaid(ev.capture());
        assertThat(ev.getValue().getEventType()).isEqualTo("ORDER_DOCUMENT_ACCOUNTING");
        assertThat(ev.getValue().getRecipientEmail()).isEqualTo("muhasebe@firma.com.tr");
    }

    @Test
    void special_requests_never_go_to_accounting_all_guests_and_the_cost_code_do() {
        when(jdbc.queryForObject(anyString(), eq(Integer.class), any(), any())).thenReturn(0);
        order.setCostCode("PRJ-2027-014");
        OrderPaidEvent.Item hotel = new OrderPaidEvent.Item("HOTEL", "Otel", "2027-01-19", "2027-01-22", BigDecimal.TEN, null, null,
                List.of(), null, null, null, null, List.of(), null, null, List.of(), null, null)
                .withSpecialRequest("Tekerlekli sandalye", "1. oda: Cem Arslan, Deniz Kaya; 2. oda: Ayşe Yıldız");
        when(orderService.paidEvent(any(), any())).thenAnswer(a -> new OrderPaidEvent(order.getId(), me, "TRY", BigDecimal.TEN, List.of(hotel)));
        service.send(me, order.getId());
        ArgumentCaptor<OrderPaidEvent> ev = ArgumentCaptor.forClass(OrderPaidEvent.class);
        verify(publisher).publishOrderPaid(ev.capture());
        assertThat(ev.getValue().getItems()).hasSize(1);
        // D129: the request text can hold health data, never to accounting
        assertThat(ev.getValue().getItems().get(0).specialRequest()).isNull();
        // s5-kurumsal-3: accounting books the stay per colleague
        assertThat(ev.getValue().getItems().get(0).otherGuests()).isEqualTo("1. oda: Cem Arslan, Deniz Kaya; 2. oda: Ayşe Yıldız");
        assertThat(ev.getValue().getCostCode()).isEqualTo("PRJ-2027-014");
    }

    @Test
    void five_a_day_owner_paid_and_address_needed() {
        when(jdbc.queryForObject(anyString(), eq(Integer.class), any(), any())).thenReturn(5);
        assertThatThrownBy(() -> service.send(me, order.getId())).isInstanceOf(BusinessRuleException.class);
        assertThatThrownBy(() -> service.send(UUID.randomUUID(), order.getId())).isInstanceOf(ResourceNotFoundException.class);
        order.setPaidAt(null);
        order.setStatus(OrderStatus.PENDING);
        assertThatThrownBy(() -> service.send(me, order.getId())).isInstanceOf(BusinessRuleException.class);
        verify(publisher, never()).publishOrderPaid(any());
    }
}
