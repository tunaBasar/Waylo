package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.domain.Order;
import com.waylo.packagebookingservice.domain.OrderItem;
import com.waylo.packagebookingservice.domain.OrderItemVertical;
import com.waylo.packagebookingservice.domain.OrderLegalAcceptance;
import com.waylo.packagebookingservice.domain.OrderSplitShare;
import com.waylo.packagebookingservice.exception.AccessDeniedException;
import com.waylo.packagebookingservice.exception.BusinessRuleException;
import com.waylo.packagebookingservice.repository.OrderItemRepository;
import com.waylo.packagebookingservice.repository.OrderLegalAcceptanceRepository;
import com.waylo.packagebookingservice.repository.OrderRepository;
import com.waylo.packagebookingservice.repository.OrderSplitShareRepository;
import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** DECISIONS-3112 6.4: stored acceptance, owner or split member only, server check off by default. */
class LegalAcceptanceServiceTest {

    OrderLegalAcceptanceRepository repo = mock(OrderLegalAcceptanceRepository.class);
    OrderRepository orders = mock(OrderRepository.class);
    OrderSplitShareRepository shares = mock(OrderSplitShareRepository.class);
    OrderItemRepository items = mock(OrderItemRepository.class);
    Clock clock = Clock.fixed(Instant.parse("2026-12-31T12:00:00Z"), ZoneOffset.UTC);
    List<OrderLegalAcceptance> stored = new ArrayList<>();

    UUID owner = UUID.randomUUID(), friend = UUID.randomUUID(), stranger = UUID.randomUUID();
    UUID orderId = UUID.randomUUID(), shareId = UUID.randomUUID();

    LegalAcceptanceService service(boolean required) {
        Order o = new Order();
        o.setId(orderId);
        o.setCustomerId(owner);
        when(orders.findById(orderId)).thenReturn(Optional.of(o));
        OrderSplitShare s = mock(OrderSplitShare.class);
        when(s.getId()).thenReturn(shareId);
        when(s.getParticipantId()).thenReturn(friend);
        when(shares.findByOrderIdOrderByCreatedAtAsc(orderId)).thenReturn(List.of(s));
        when(repo.findByOrderIdAndUserIdOrderByAcceptedAtAsc(any(), any())).thenAnswer(inv ->
                stored.stream().filter(a -> a.getOrderId().equals(inv.getArgument(0)) && a.getUserId().equals(inv.getArgument(1))).toList());
        doAnswer(inv -> { OrderLegalAcceptance a = inv.getArgument(0); stored.add(a); return a; }).when(repo).saveAndFlush(any());
        return new LegalAcceptanceService(repo, orders, shares, items, clock, required);
    }

    @Test
    void ownerAcceptsTheWholeOrderOnceIdempotent() {
        var svc = service(false);
        var a = svc.accept(owner, orderId, new LegalAcceptanceService.AcceptRequest("taslak-2026-12-31", "web", null));
        svc.accept(owner, orderId, new LegalAcceptanceService.AcceptRequest("taslak-2026-12-31", "WEB", null));
        assertThat(stored).hasSize(1);
        assertThat(a.channel()).isEqualTo("WEB");
        assertThat(a.acceptedAt()).isEqualTo(clock.instant());
        assertThat(a.shareId()).isNull();
        assertThat(svc.hasAccepted(owner, orderId, null)).isTrue();
        assertThat(svc.hasAccepted(owner, orderId, shareId)).isFalse();
    }

    @Test
    void eachPayerAcceptsHisOwnShare() {
        var svc = service(false);
        svc.accept(friend, orderId, new LegalAcceptanceService.AcceptRequest("v1", "APP", shareId));
        assertThat(svc.hasAccepted(friend, orderId, shareId)).isTrue();
        assertThat(svc.hasAccepted(owner, orderId, shareId)).isFalse();
        assertThatThrownBy(() -> svc.accept(friend, orderId, new LegalAcceptanceService.AcceptRequest("v1", "APP", null)))
                .isInstanceOf(AccessDeniedException.class);
        assertThatThrownBy(() -> svc.accept(stranger, orderId, new LegalAcceptanceService.AcceptRequest("v1", "APP", shareId)))
                .isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void invalidInputIsRefused() {
        var svc = service(false);
        assertThatThrownBy(() -> svc.accept(owner, orderId, new LegalAcceptanceService.AcceptRequest("v1", "FAX", null)))
                .isInstanceOf(BusinessRuleException.class);
        assertThatThrownBy(() -> svc.accept(owner, orderId, null)).isInstanceOf(BusinessRuleException.class);
    }

    @Test
    void serverCheckIsOffByDefaultAndRefusesWhenOn() {
        service(false).requireIfEnabled(friend, orderId, shareId); // off: no refusal
        var on = service(true);
        assertThatThrownBy(() -> on.requireIfEnabled(friend, orderId, shareId))
                .isInstanceOf(BusinessRuleException.class)
                .extracting(e -> ((BusinessRuleException) e).getRuleCode()).isEqualTo("LEGAL_ACCEPTANCE_REQUIRED");
        on.accept(friend, orderId, new LegalAcceptanceService.AcceptRequest("v1", "APP", shareId));
        on.requireIfEnabled(friend, orderId, shareId);
    }

    static OrderItem item(OrderItemVertical v) {
        OrderItem i = mock(OrderItem.class);
        when(i.getVertical()).thenReturn(v);
        return i;
    }

    @Test
    void theServerNamesTheDocumentsFromTheItems() {
        assertThat(LegalAcceptanceService.documentsOf(List.of(item(OrderItemVertical.HOTEL)))).isEqualTo("OBF+MSS");
        assertThat(LegalAcceptanceService.documentsOf(List.of(item(OrderItemVertical.TOUR)))).isEqualTo("PT");
        assertThat(LegalAcceptanceService.documentsOf(List.of(item(OrderItemVertical.TOUR), item(OrderItemVertical.FLIGHT)))).isEqualTo("OBF+MSS+PT");
    }

    @Test
    void aTourOrderStoresThePackageTourDocuments() {
        var svc = service(false);
        var tour = item(OrderItemVertical.TOUR);
        when(items.findByOrderId(orderId)).thenReturn(List.of(tour));
        var a = svc.accept(owner, orderId, new LegalAcceptanceService.AcceptRequest("taslak-2027-01-01-1", "APP", null));
        assertThat(a.documentVersion()).isEqualTo("taslak-2027-01-01-1|PT");
        assertThat(a.documents()).containsExactly("PT");
        assertThatThrownBy(() -> svc.accept(owner, orderId, new LegalAcceptanceService.AcceptRequest("x|PT", "APP", null)))
                .isInstanceOf(BusinessRuleException.class);
    }
}
