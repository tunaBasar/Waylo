package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.client.BusHoldClient;
import com.waylo.packagebookingservice.client.CarHoldClient;
import com.waylo.packagebookingservice.client.CrmClient;
import com.waylo.packagebookingservice.client.FlightHoldClient;
import com.waylo.packagebookingservice.client.HotelHoldClient;
import com.waylo.packagebookingservice.client.PaymentEscrowClient;
import com.waylo.packagebookingservice.client.PricingClient;
import com.waylo.packagebookingservice.domain.Order;
import com.waylo.packagebookingservice.domain.OrderSplitShare;
import com.waylo.packagebookingservice.domain.OrderStatus;
import com.waylo.packagebookingservice.domain.SplitStatus;
import com.waylo.packagebookingservice.dto.OrderResponse;
import com.waylo.packagebookingservice.event.OrderEventPublisher;
import com.waylo.packagebookingservice.exception.AccessDeniedException;
import com.waylo.packagebookingservice.exception.BusinessRuleException;
import com.waylo.packagebookingservice.repository.OrderItemRepository;
import com.waylo.packagebookingservice.repository.OrderRepository;
import com.waylo.packagebookingservice.repository.OrderSplitRepository;
import com.waylo.packagebookingservice.repository.OrderSplitShareRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

/** Split participant visibility and the split guards of the normal order paths (SPLIT-BILL-CONTRACT.md section 2). */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class OrderSplitVisibilityTest {

    @Mock OrderRepository orderRepository;
    @Mock OrderItemRepository orderItemRepository;
    @Mock OrderEventPublisher eventPublisher;
    @Mock HotelHoldClient hotelHoldClient;
    @Mock CarHoldClient carHoldClient;
    @Mock BusHoldClient busHoldClient;
    @Mock FlightHoldClient flightHoldClient;
    @Mock PaymentEscrowClient paymentEscrowClient;
    @Mock VoucherService voucherService;
    @Mock PricingClient pricingClient;
    @Mock OrderSplitRepository splitRepository;
    @Mock OrderSplitShareRepository shareRepository;
    @Mock CrmClient crmClient;

    final UUID owner = UUID.randomUUID();
    final UUID friend = UUID.randomUUID();
    final UUID orderId = UUID.randomUUID();
    OrderServiceImpl service;
    Order order;

    @BeforeEach
    void setUp() {
        service = new OrderServiceImpl(orderRepository, orderItemRepository, eventPublisher, hotelHoldClient, carHoldClient,
                busHoldClient, flightHoldClient, UUID.randomUUID().toString(), paymentEscrowClient, voucherService,
                new PricingApplier(pricingClient), new CancellationPolicyResolver("", "", "", "", "", ""),
                splitRepository, shareRepository, crmClient, org.mockito.Mockito.mock(com.waylo.packagebookingservice.client.CheckinClient.class));
        order = new Order();
        order.setId(orderId);
        order.setCustomerId(owner);
        order.setCurrency("TRY");
        order.setTotalAmount(new BigDecimal("100.00"));
        order.setStatus(OrderStatus.PENDING);
        when(orderRepository.findById(orderId)).thenReturn(Optional.of(order));
        when(orderItemRepository.findByOrderId(orderId)).thenReturn(List.of());
        when(crmClient.displayNames(anyString())).thenReturn(new CrmClient.Envelope<>(true, Map.of(owner.toString(), "Ece K."), null));
    }

    private void participant(boolean visible) {
        when(shareRepository.existsByOrderIdAndParticipantIdAndStatusIn(eq(orderId), eq(friend), any())).thenReturn(visible);
    }

    @Test
    void acceptedOrPaidParticipant_readsOrderAsShared() {
        participant(true);
        OrderResponse r = service.getById(friend, orderId);
        assertThat(r.shared()).isTrue();
        assertThat(r.ownerDisplayName()).isEqualTo("Ece K.");
        assertThat(service.getById(owner, orderId).shared()).isFalse();
    }

    @Test
    void invitedOrStranger_cannotReadOrderOrVouchers() {
        participant(false);
        assertThatThrownBy(() -> service.getById(friend, orderId)).isInstanceOf(AccessDeniedException.class);
        assertThatThrownBy(() -> service.getVouchers(friend, orderId)).isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void participant_readsVouchers() {
        participant(true);
        when(voucherService.listForOrder(orderId)).thenReturn(List.of());
        assertThat(service.getVouchers(friend, orderId)).isEmpty();
        verify(voucherService).listForOrder(orderId);
    }

    @Test
    void listOwn_includesSharedOrdersWithOwnerName() {
        OrderSplitShare s = new OrderSplitShare();
        s.setOrderId(orderId);
        when(orderRepository.findByCustomerIdOrderByCreatedAtDesc(friend)).thenReturn(List.of());
        when(shareRepository.findByParticipantIdAndStatusIn(eq(friend), any())).thenReturn(List.of(s));
        when(orderRepository.findAllById(any())).thenReturn(List.of(order));
        List<OrderResponse> list = service.listOwn(friend);
        assertThat(list).hasSize(1);
        assertThat(list.get(0).shared()).isTrue();
        assertThat(list.get(0).ownerDisplayName()).isEqualTo("Ece K.");
    }

    @Test
    void splitFlag_trueOnlyWhenAnOrderSplitExists_detailAndList() {
        assertThat(service.getById(owner, orderId).split()).isFalse();
        when(splitRepository.existsById(orderId)).thenReturn(true);
        assertThat(service.getById(owner, orderId).split()).isTrue();

        com.waylo.packagebookingservice.domain.OrderSplit existing = new com.waylo.packagebookingservice.domain.OrderSplit();
        existing.setOrderId(orderId);
        when(orderRepository.findByCustomerIdOrderByCreatedAtDesc(owner)).thenReturn(List.of(order));
        when(shareRepository.findByParticipantIdAndStatusIn(eq(owner), any())).thenReturn(List.of());
        when(splitRepository.findAllById(any())).thenReturn(List.of(existing));
        assertThat(service.listOwn(owner)).singleElement().satisfies(r -> assertThat(r.split()).isTrue());

        when(splitRepository.findAllById(any())).thenReturn(List.of());
        assertThat(service.listOwn(owner)).singleElement().satisfies(r -> assertThat(r.split()).isFalse());
    }

    @Test
    void openSplit_blocksWholeOrderPaidCancelAndPendingExpiry() {
        when(splitRepository.existsByOrderIdAndStatus(orderId, SplitStatus.OPEN)).thenReturn(true);
        assertThatThrownBy(() -> service.markPaid(orderId)).isInstanceOfSatisfying(BusinessRuleException.class,
                e -> assertThat(e.getRuleCode()).isEqualTo("ORDER_SPLIT"));
        assertThatThrownBy(() -> service.cancel(owner, orderId, null)).isInstanceOfSatisfying(BusinessRuleException.class,
                e -> assertThat(e.getRuleCode()).isEqualTo("SPLIT_OPEN"));
        order.setHoldExpiresAt(Instant.parse("2026-01-01T00:00:00Z"));
        when(orderRepository.findByIdForUpdateSkipLocked(orderId)).thenReturn(Optional.of(order));
        assertThat(service.expireIfStale(orderId, Instant.parse("2026-02-01T00:00:00Z"))).isFalse();
        assertThat(service.getInternal(orderId).split()).isTrue();
    }

    @Test
    void cancelForSplit_pendingBecomesCancelled_otherwiseNoop() {
        service.cancelForSplit(orderId);
        assertThat(order.getStatus()).isEqualTo(OrderStatus.CANCELLED);
        order.setStatus(OrderStatus.CONFIRMED);
        service.cancelForSplit(orderId);
        assertThat(order.getStatus()).isEqualTo(OrderStatus.CONFIRMED);
    }
}
