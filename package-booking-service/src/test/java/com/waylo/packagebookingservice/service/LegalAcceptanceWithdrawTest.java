package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.domain.Order;
import com.waylo.packagebookingservice.domain.OrderLegalAcceptance;
import com.waylo.packagebookingservice.exception.AccessDeniedException;
import com.waylo.packagebookingservice.exception.BusinessRuleException;
import com.waylo.packagebookingservice.repository.OrderItemRepository;
import com.waylo.packagebookingservice.repository.OrderLegalAcceptanceRepository;
import com.waylo.packagebookingservice.repository.OrderRepository;
import com.waylo.packagebookingservice.repository.OrderSplitShareRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/** i3 (01.01.2027): ticked, unticked, paid. An untick withdraws the acceptance until the box is ticked again. */
class LegalAcceptanceWithdrawTest {

    record Change(UUID orderId, UUID shareId, UUID userId, boolean accepted) { }

    OrderLegalAcceptanceRepository repo = mock(OrderLegalAcceptanceRepository.class);
    OrderRepository orders = mock(OrderRepository.class);
    OrderSplitShareRepository shares = mock(OrderSplitShareRepository.class);
    OrderItemRepository items = mock(OrderItemRepository.class);
    List<OrderLegalAcceptance> stored = new ArrayList<>();
    List<Change> changes = new ArrayList<>();
    UUID owner = UUID.randomUUID();
    UUID orderId = UUID.randomUUID();
    LegalAcceptanceService svc;

    @BeforeEach
    void setUp() {
        Order o = new Order();
        o.setId(orderId);
        o.setCustomerId(owner);
        when(orders.findById(orderId)).thenReturn(Optional.of(o));
        when(repo.findByOrderIdAndUserIdOrderByAcceptedAtAsc(any(), any())).thenAnswer(inv ->
                stored.stream().filter(a -> a.getOrderId().equals(inv.getArgument(0)) && a.getUserId().equals(inv.getArgument(1))).toList());
        doAnswer(inv -> { OrderLegalAcceptance a = inv.getArgument(0); stored.add(a); return a; }).when(repo).saveAndFlush(any());
        doAnswer(inv -> { changes.add(new Change(inv.getArgument(1), inv.getArgument(2), inv.getArgument(3), inv.getArgument(4))); return null; })
                .when(repo).recordChange(any(), any(), any(), any(), anyBoolean(), any(), any());
        when(repo.latestChange(any(), any(), any())).thenAnswer(inv -> changes.stream()
                .filter(c -> c.orderId().equals(inv.getArgument(0)) && c.userId().equals(inv.getArgument(1))
                        && Objects.equals(c.shareId(), inv.getArgument(2)))
                .reduce((a, b) -> b).map(c -> List.of(c.accepted())).orElse(List.of()));
        svc = new LegalAcceptanceService(repo, orders, shares, items, Clock.fixed(Instant.parse("2027-01-01T10:00:00Z"), ZoneOffset.UTC), true);
    }

    private void tick() {
        svc.accept(owner, orderId, new LegalAcceptanceService.AcceptRequest("taslak-2027-01-01-1", "WEB", null));
    }

    @Test
    void tickUntickRefusesThePayment() {
        tick();
        svc.requireIfEnabled(owner, orderId, null);
        svc.withdraw(owner, orderId, null, "WEB");
        assertThat(svc.hasAccepted(owner, orderId, null)).isFalse();
        assertThatThrownBy(() -> svc.requireIfEnabled(owner, orderId, null))
                .isInstanceOf(BusinessRuleException.class).hasMessageContaining("accepted");
        assertThat(stored).hasSize(1); // the first acceptance stays as evidence
    }

    @Test
    void tickAgainCountsAndIsRecorded() {
        tick();
        svc.withdraw(owner, orderId, null, "APP");
        tick();
        assertThat(svc.hasAccepted(owner, orderId, null)).isTrue();
        assertThat(changes).extracting(Change::accepted).containsExactly(false, true);
        assertThat(stored).hasSize(1);
    }

    @Test
    void withdrawWithoutAcceptanceChangesNothingAndStrangersAreRefused() {
        svc.withdraw(owner, orderId, null, "WEB");
        assertThat(changes).isEmpty();
        tick();
        svc.withdraw(owner, orderId, null, "WEB");
        svc.withdraw(owner, orderId, null, "WEB");
        assertThat(changes).hasSize(1);
        assertThatThrownBy(() -> svc.withdraw(UUID.randomUUID(), orderId, null, "WEB")).isInstanceOf(AccessDeniedException.class);
        assertThatThrownBy(() -> svc.withdraw(owner, orderId, null, "FAX")).isInstanceOf(BusinessRuleException.class);
    }

    @Test
    void afterThePaymentTheAcceptanceIsLocked() {
        tick();
        orders.findById(orderId).orElseThrow().setStatus(com.waylo.packagebookingservice.domain.OrderStatus.CONFIRMED);
        assertThatThrownBy(() -> svc.withdraw(owner, orderId, null, "WEB"))
                .isInstanceOfSatisfying(com.waylo.packagebookingservice.exception.CheckinStateException.class, e -> {
                    assertThat(e.getCode()).isEqualTo("ACCEPTANCE_LOCKED");
                    assertThat(e.getStatus().value()).isEqualTo(409);
                });
        assertThat(svc.hasAccepted(owner, orderId, null)).isTrue();
        for (var s : List.of(com.waylo.packagebookingservice.domain.OrderStatus.CANCELLED, com.waylo.packagebookingservice.domain.OrderStatus.EXPIRED)) {
            orders.findById(orderId).orElseThrow().setStatus(s);
            assertThatThrownBy(() -> svc.withdraw(owner, orderId, null, "WEB")).hasFieldOrPropertyWithValue("code", "ACCEPTANCE_LOCKED");
        }
        assertThat(changes).isEmpty();
    }

    @Test
    void aTickAfterThePaymentWritesNoChangeRow() {
        tick();
        svc.withdraw(owner, orderId, null, "WEB");
        orders.findById(orderId).orElseThrow().setStatus(com.waylo.packagebookingservice.domain.OrderStatus.CONFIRMED);
        tick();
        assertThat(changes).extracting(Change::accepted).containsExactly(false);
    }

    @Test
    void aPaidShareIsLockedWhileTheOrderIsStillOpen() {
        UUID shareId = UUID.randomUUID();
        com.waylo.packagebookingservice.domain.OrderSplitShare s = mock(com.waylo.packagebookingservice.domain.OrderSplitShare.class);
        when(s.getId()).thenReturn(shareId);
        when(s.getParticipantId()).thenReturn(owner);
        when(s.getStatus()).thenReturn(com.waylo.packagebookingservice.domain.SplitShareStatus.ACCEPTED);
        when(shares.findByOrderIdOrderByCreatedAtAsc(orderId)).thenReturn(List.of(s));
        svc.accept(owner, orderId, new LegalAcceptanceService.AcceptRequest("taslak-2027-01-01-1", "WEB", shareId));
        when(s.getStatus()).thenReturn(com.waylo.packagebookingservice.domain.SplitShareStatus.PAID);
        assertThatThrownBy(() -> svc.withdraw(owner, orderId, shareId, "WEB")).hasFieldOrPropertyWithValue("code", "ACCEPTANCE_LOCKED");
        when(s.getStatus()).thenReturn(com.waylo.packagebookingservice.domain.SplitShareStatus.ACCEPTED);
        svc.withdraw(owner, orderId, shareId, "WEB");
        assertThat(svc.hasAccepted(owner, orderId, shareId)).isFalse();
    }

    @Test
    void aTickWithoutAnyUntickRecordsNoChangeRow() {
        tick();
        tick();
        assertThat(changes).isEmpty();
        assertThat(svc.hasAccepted(owner, orderId, null)).isTrue();
    }
}
