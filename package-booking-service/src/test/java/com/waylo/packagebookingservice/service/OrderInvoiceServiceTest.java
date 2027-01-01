package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.client.AuthAccessClient;
import com.waylo.packagebookingservice.domain.CustomerInvoiceProfile;
import com.waylo.packagebookingservice.domain.Order;
import com.waylo.packagebookingservice.domain.OrderInvoice;
import com.waylo.packagebookingservice.domain.OrderItem;
import com.waylo.packagebookingservice.domain.OrderStatus;
import com.waylo.packagebookingservice.dto.InvoiceDtos.InvoiceRequest;
import com.waylo.packagebookingservice.dto.InvoiceDtos.InvoiceResponse;
import com.waylo.packagebookingservice.exception.AccessDeniedException;
import com.waylo.packagebookingservice.exception.BusinessRuleException;
import com.waylo.packagebookingservice.exception.ResourceNotFoundException;
import com.waylo.packagebookingservice.repository.CustomerInvoiceProfileRepository;
import com.waylo.packagebookingservice.repository.OrderInvoiceRepository;
import com.waylo.packagebookingservice.repository.OrderItemRepository;
import com.waylo.packagebookingservice.repository.OrderRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class OrderInvoiceServiceTest {

    private static final Instant NOW = Instant.parse("2026-12-31T10:00:00Z");
    private static final String VKN = "1234567890";
    private static final String TCKN = "10000000146";

    private final OrderRepository orders = mock(OrderRepository.class);
    private final OrderItemRepository items = mock(OrderItemRepository.class);
    private final OrderInvoiceRepository invoices = mock(OrderInvoiceRepository.class);
    private final CustomerInvoiceProfileRepository profiles = mock(CustomerInvoiceProfileRepository.class);
    private final AuthAccessClient auth = mock(AuthAccessClient.class);
    private final OrderInvoiceService service = new OrderInvoiceService(orders, items, invoices, profiles, auth,
            Clock.fixed(NOW, ZoneOffset.UTC));

    private final UUID customer = UUID.randomUUID();
    private final UUID orderId = UUID.randomUUID();
    private final Map<UUID, OrderInvoice> store = new HashMap<>();
    private Order order;

    @BeforeEach
    void setUp() {
        order = new Order();
        order.setId(orderId);
        order.setCustomerId(customer);
        order.setStatus(OrderStatus.PENDING);
        when(orders.findById(orderId)).thenReturn(Optional.of(order));
        when(invoices.findById(any())).thenAnswer(a -> Optional.ofNullable(store.get(a.<UUID>getArgument(0))));
        when(invoices.save(any())).thenAnswer(a -> { OrderInvoice i = a.getArgument(0); store.put(i.getOrderId(), i); return i; });
        when(profiles.findById(any())).thenReturn(Optional.empty());
    }

    private static InvoiceRequest company(String number, boolean save) {
        return new InvoiceRequest("COMPANY", "  Örnek  Turizm A.Ş. ", "Kadıköy", number, "Moda Cad. 1, Kadıköy", "Muhasebe@Ornek.com.tr", save);
    }

    @Test
    void rules_accept_company_and_sole_trader_numbers_with_checksum() {
        assertThat(InvoiceRules.validTaxNumber(VKN)).isTrue();
        assertThat(InvoiceRules.validTaxNumber("4840847211")).isTrue();
        assertThat(InvoiceRules.validTaxNumber("1234567891")).isFalse();
        assertThat(InvoiceRules.validTaxNumber(TCKN)).isTrue();
        assertThat(InvoiceRules.validTaxNumber("10000000147")).isFalse();
        assertThat(InvoiceRules.validTaxNumber("123456789")).isFalse();
        assertThat(InvoiceRules.validTaxNumber("12345678901234")).isFalse();
    }

    @Test
    void company_invoice_is_stored_normalized_and_saved_for_next_time() {
        InvoiceResponse r = service.putOwn(customer, orderId, company("123 456 7890", true));
        assertThat(r.kind()).isEqualTo("COMPANY");
        assertThat(r.title()).isEqualTo("Örnek Turizm A.Ş.");
        assertThat(r.taxNumber()).isEqualTo(VKN);
        assertThat(r.email()).isEqualTo("muhasebe@ornek.com.tr");
        ArgumentCaptor<CustomerInvoiceProfile> p = ArgumentCaptor.forClass(CustomerInvoiceProfile.class);
        verify(profiles).save(p.capture());
        assertThat(p.getValue().getTaxNumber()).isEqualTo(VKN);
    }

    @Test
    void sole_trader_uses_eleven_digits_and_no_profile_without_consent() {
        assertThat(service.putOwn(customer, orderId, company(TCKN, false)).taxNumber()).isEqualTo(TCKN);
        verify(profiles, never()).save(any());
    }

    @Test
    void wrong_checksum_names_the_field_and_stores_nothing() {
        assertThatThrownBy(() -> service.putOwn(customer, orderId, company("1234567891", false)))
                .isInstanceOf(BusinessRuleException.class)
                .satisfies(e -> {
                    BusinessRuleException b = (BusinessRuleException) e;
                    assertThat(b.getRuleCode()).isEqualTo("INVOICE_INVALID");
                    assertThat(b.getDetails()).containsEntry("field", "taxNumber");
                    assertThat(b.getMessage()).doesNotContain("1234567891");
                });
        assertThat(store).isEmpty();
    }

    @Test
    void snapshot_is_frozen_after_payment_and_profile_changes_do_not_touch_it() {
        service.putOwn(customer, orderId, company(VKN, true));
        order.setStatus(OrderStatus.CONFIRMED);
        order.setPaidAt(NOW);
        assertThatThrownBy(() -> service.putOwn(customer, orderId, new InvoiceRequest("PERSONAL", null, null, null, null, null, null)))
                .isInstanceOf(BusinessRuleException.class).hasFieldOrPropertyWithValue("ruleCode", "INVOICE_LOCKED");
        InvoiceResponse r = service.getOwn(customer, orderId);
        assertThat(r.locked()).isTrue();
        assertThat(r.taxNumber()).isEqualTo(VKN);
    }

    @Test
    void foreign_order_is_not_found() {
        assertThatThrownBy(() -> service.getOwn(UUID.randomUUID(), orderId)).isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> service.putOwn(UUID.randomUUID(), orderId, company(VKN, false))).isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void no_row_means_personal() {
        assertThat(service.getOwn(customer, orderId).kind()).isEqualTo("PERSONAL");
    }

    @Test
    void partner_sees_only_paid_orders_with_its_own_item() {
        UUID org = UUID.randomUUID();
        UUID user = UUID.randomUUID();
        UUID itemId = UUID.randomUUID();
        OrderItem item = new OrderItem();
        item.setId(itemId);
        item.setOrderId(orderId);
        item.setSupplierOrganizationId(org);
        when(items.findById(itemId)).thenReturn(Optional.of(item));
        when(auth.check(user, org, "RESERVATION_READ")).thenReturn(new AuthAccessClient.AccessDecision(true, List.of()));
        when(auth.check(user, org, "FINANCE_READ")).thenReturn(new AuthAccessClient.AccessDecision(true, List.of()));
        service.putOwn(customer, orderId, company(VKN, false));

        assertThatThrownBy(() -> service.forPartnerItem(user, org, itemId)).isInstanceOf(ResourceNotFoundException.class);
        order.setStatus(OrderStatus.CONFIRMED);
        order.setPaidAt(NOW);
        assertThat(service.forPartnerItem(user, org, itemId).taxNumber()).isEqualTo(VKN);

        UUID otherOrg = UUID.randomUUID();
        when(auth.check(user, otherOrg, "RESERVATION_READ")).thenReturn(new AuthAccessClient.AccessDecision(true, List.of()));
        when(auth.check(user, otherOrg, "FINANCE_READ")).thenReturn(new AuthAccessClient.AccessDecision(true, List.of()));
        assertThatThrownBy(() -> service.forPartnerItem(user, otherOrg, itemId)).isInstanceOf(ResourceNotFoundException.class);

        UUID stranger = UUID.randomUUID();
        when(auth.check(stranger, org, "RESERVATION_READ")).thenReturn(new AuthAccessClient.AccessDecision(false, List.of()));
        assertThatThrownBy(() -> service.forPartnerItem(stranger, org, itemId)).isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void staff_reads_reservations_but_not_the_invoice_data_s4() {
        UUID org = UUID.randomUUID();
        UUID staff = UUID.randomUUID();
        UUID itemId = UUID.randomUUID();
        OrderItem item = new OrderItem();
        item.setId(itemId);
        item.setOrderId(orderId);
        item.setSupplierOrganizationId(org);
        when(items.findById(itemId)).thenReturn(Optional.of(item));
        service.putOwn(customer, orderId, company(VKN, false));
        order.setStatus(OrderStatus.CONFIRMED);
        order.setPaidAt(NOW);
        for (String role : List.of("ORGANIZATION_STAFF", "HOTEL_STAFF")) {
            when(auth.check(staff, org, "RESERVATION_READ")).thenReturn(new AuthAccessClient.AccessDecision(true, List.of(role)));
            when(auth.check(staff, org, "FINANCE_READ")).thenReturn(new AuthAccessClient.AccessDecision(false, List.of(role)));
            assertThatThrownBy(() -> service.forPartnerItem(staff, org, itemId)).as(role).isInstanceOf(AccessDeniedException.class);
        }
    }
}
