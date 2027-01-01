package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.domain.Order;
import com.waylo.packagebookingservice.domain.OrderItem;
import com.waylo.packagebookingservice.domain.OrderItemVertical;
import com.waylo.packagebookingservice.domain.OrderSplitShare;
import com.waylo.packagebookingservice.domain.OrderStatus;
import com.waylo.packagebookingservice.domain.SplitShareStatus;
import com.waylo.packagebookingservice.exception.BusinessRuleException;
import com.waylo.packagebookingservice.exception.ResourceNotFoundException;
import com.waylo.packagebookingservice.repository.OrderInvoiceRepository;
import com.waylo.packagebookingservice.repository.OrderItemRepository;
import com.waylo.packagebookingservice.repository.OrderRepository;
import com.waylo.packagebookingservice.repository.OrderSplitRepository;
import com.waylo.packagebookingservice.repository.OrderSplitShareRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class StatementServiceTest {

    private final OrderRepository orders = mock(OrderRepository.class);
    private final OrderItemRepository items = mock(OrderItemRepository.class);
    private final OrderInvoiceRepository invoices = mock(OrderInvoiceRepository.class);
    private final OrderSplitRepository splits = mock(OrderSplitRepository.class);
    private final OrderSplitShareRepository shares = mock(OrderSplitShareRepository.class);
    private final com.waylo.packagebookingservice.specialrequest.SpecialRequestService specialRequests =
            mock(com.waylo.packagebookingservice.specialrequest.SpecialRequestService.class);
    private final StatementService service = new StatementService(orders, items, invoices, splits, shares, specialRequests);
    private final UUID me = UUID.randomUUID();
    private Order paid;
    private Order foreign;

    private static Order order(UUID customer, String total, Instant paidAt) {
        Order o = new Order();
        o.setId(UUID.randomUUID());
        o.setCustomerId(customer);
        o.setStatus(OrderStatus.CONFIRMED);
        o.setTotalAmount(new BigDecimal(total));
        o.setPaidAt(paidAt);
        return o;
    }

    private static OrderItem hotel(UUID orderId, String tax, String fee, String refund) {
        OrderItem i = new OrderItem();
        i.setOrderId(orderId);
        i.setVertical(OrderItemVertical.HOTEL);
        i.setDescription("=HYPERLINK(\"x\") Waylo Ankara Business");
        i.setTaxAmount(new BigDecimal(tax));
        i.setServiceFeeAmount(fee == null ? null : new BigDecimal(fee));
        i.setRefundAmount(refund == null ? null : new BigDecimal(refund));
        i.setCheckIn(LocalDate.parse("2027-01-19"));
        i.setCheckOut(LocalDate.parse("2027-01-22"));
        i.setPassengerFirstName("Cem");
        i.setPassengerLastName("Arslan");
        return i;
    }

    @BeforeEach
    void setUp() {
        paid = order(me, "12240.00", Instant.parse("2027-01-05T09:00:00Z"));
        paid.setCostCode("PRJ-42");
        Order pending = order(me, "500.00", null);
        pending.setStatus(OrderStatus.PENDING);
        foreign = order(UUID.randomUUID(), "1000.00", Instant.parse("2027-01-06T09:00:00Z"));
        when(orders.findByCustomerIdOrderByCreatedAtDesc(me)).thenReturn(List.of(paid, pending));
        when(splits.findAllById(any())).thenReturn(List.of());
        when(items.findByOrderId(paid.getId())).thenReturn(List.of(hotel(paid.getId(), "1213.00", "0", "1000.00")));
        when(items.findByOrderId(foreign.getId())).thenReturn(List.of(hotel(foreign.getId(), "100.00", "20.00", null)));
        when(invoices.findById(any())).thenReturn(Optional.empty());
        OrderSplitShare s = new OrderSplitShare();
        s.setOrderId(foreign.getId());
        s.setParticipantId(me);
        s.setPayerId(me);
        s.setAmount(new BigDecimal("250.00"));
        s.setStatus(SplitShareStatus.PAID);
        s.setPaidAt(Instant.parse("2027-01-07T09:00:00Z"));
        when(shares.findByParticipantIdAndStatusIn(any(), any())).thenReturn(List.of(s));
        when(orders.findAllById(any())).thenReturn(List.of(foreign));
    }

    @Test
    void paid_own_orders_and_the_payers_share_with_totals() {
        var st = service.statement(me, LocalDate.parse("2027-01-01"), LocalDate.parse("2027-01-31"), "purchase");
        assertThat(st.rows()).hasSize(2);
        var own = st.rows().get(0);
        assertThat(own.gross()).isEqualByComparingTo("12240.00");
        assertThat(own.refunded()).isEqualByComparingTo("1000.00");
        assertThat(own.remaining()).isEqualByComparingTo("11240.00");
        assertThat(own.costCode()).isEqualTo("PRJ-42");
        assertThat(own.travellers()).isEqualTo("Cem Arslan");
        assertThat(own.kindCodes()).containsExactly("HOTEL");
        var share = st.rows().get(1);
        assertThat(share.share()).isTrue();
        assertThat(share.gross()).isEqualByComparingTo("250.00");
        assertThat(share.vat()).isEqualByComparingTo("25.00");
        assertThat(share.serviceFee()).isEqualByComparingTo("5.00");
        assertThat(st.totals().gross()).isEqualByComparingTo("12490.00");
    }

    @Test
    void travellers_name_every_guest_per_room_never_the_request_text() {
        OrderItem h = hotel(paid.getId(), "1213.00", "0", null);
        h.setId(UUID.randomUUID());
        when(items.findByOrderId(paid.getId())).thenReturn(List.of(h));
        when(specialRequests.byItems(any())).thenReturn(java.util.Map.of(h.getId(), new com.waylo.packagebookingservice.specialrequest.SpecialRequestService.View(
                h.getId(), paid.getId(), null, "HOTEL", null, null, "Diyabetim var", List.of(List.of("Deniz Kaya"), List.of("Ayşe Yıldız")),
                "OPEN", null, null, null, null)));
        var own = service.statement(me, LocalDate.parse("2027-01-01"), LocalDate.parse("2027-01-31"), "purchase").rows().get(0);
        assertThat(own.travellers()).isEqualTo("1. oda: Cem Arslan, Deniz Kaya; 2. oda: Ayşe Yıldız");
        assertThat(own.travellers()).doesNotContain("Diyabet");
    }

    @Test
    void travel_date_range_and_limits() {
        assertThat(service.statement(me, LocalDate.parse("2027-01-20"), LocalDate.parse("2027-01-31"), "TRAVEL").rows()).isEmpty();
        assertThat(service.statement(me, LocalDate.parse("2027-01-19"), LocalDate.parse("2027-01-19"), "TRAVEL").rows()).hasSize(2);
        assertThatThrownBy(() -> service.statement(me, LocalDate.parse("2026-01-01"), LocalDate.parse("2027-01-31"), null))
                .isInstanceOf(BusinessRuleException.class);
        assertThatThrownBy(() -> service.statement(me, LocalDate.parse("2027-01-31"), LocalDate.parse("2027-01-01"), null))
                .isInstanceOf(BusinessRuleException.class);
    }

    @Test
    void csv_has_bom_turkish_letters_and_escapes_formulas() {
        var st = service.statement(me, LocalDate.parse("2027-01-01"), LocalDate.parse("2027-01-31"), null);
        String csv = new String(service.csv(st), StandardCharsets.UTF_8);
        assertThat(csv).startsWith("\uFEFFSipariş no;Satın alma tarihi");
        assertThat(csv).contains("\"'=HYPERLINK(\"\"x\"\") Waylo Ankara Business\"");
        assertThat(csv).contains("12240,00").contains("PRJ-42").contains("Toplam (2 satır)");
    }

    @Test
    void cost_code_owner_only_at_most_40() {
        when(orders.findById(paid.getId())).thenReturn(Optional.of(paid));
        when(orders.findById(foreign.getId())).thenReturn(Optional.of(foreign));
        assertThat(service.setCostCode(me, paid.getId(), "  Proje   7 ")).isEqualTo("Proje 7");
        assertThat(service.setCostCode(me, paid.getId(), "")).isNull();
        assertThatThrownBy(() -> service.setCostCode(me, paid.getId(), "x".repeat(41))).isInstanceOf(BusinessRuleException.class);
        assertThatThrownBy(() -> service.setCostCode(me, foreign.getId(), "A")).isInstanceOf(ResourceNotFoundException.class);
    }
}
