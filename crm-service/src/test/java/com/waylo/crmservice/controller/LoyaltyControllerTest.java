package com.waylo.crmservice.controller;

import com.waylo.crmservice.domain.LoyaltyTransaction;
import com.waylo.crmservice.service.LoyaltyLedger;
import com.waylo.crmservice.service.LoyaltyService;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** LOYALTY-CONTRACT.md 5: own balance + history + "Nasıl çalışır?", admin adjustment, internal hold/commit/release. */
class LoyaltyControllerTest {

    private final LoyaltyLedger ledger = mock(LoyaltyLedger.class);
    private final LoyaltyService loyalty = mock(LoyaltyService.class);
    private final LoyaltyController controller = new LoyaltyController(ledger, loyalty);
    private final UUID uid = UUID.randomUUID();

    @Test
    void mineShowsBalanceInPointsAndTl_historyAndRules() {
        when(ledger.balance(uid)).thenReturn(new LoyaltyLedger.Balance(uid, 1_250, 0, new BigDecimal("12.50")));
        var e = new LoyaltyLedger.Entry(UUID.randomUUID(), LoyaltyTransaction.Type.EARN, 980, null, null, null, Instant.now());
        when(ledger.history(uid, 0, 20)).thenReturn(List.of(e));
        when(loyalty.isEnabled()).thenReturn(true);

        var body = controller.mine(uid, 0, 20).getBody().data();

        assertThat(body.points()).isEqualTo(1_250);
        assertThat(body.valueTl()).isEqualByComparingTo("12.50");
        assertThat(body.history()).containsExactly(e);
        assertThat(body.howItWorks()).anyMatch(t -> t.contains("100 puan = 1 TL")).anyMatch(t -> t.contains("en fazla yarısı"))
                .anyMatch(t -> t.contains("kullandıktan sonra"));
    }

    @Test
    void adjustPassesAdminAndReason() {
        UUID cid = UUID.randomUUID();
        controller.adjust(cid, "admin-1", new LoyaltyController.AdjustRequest(-500, "Hatalı yükleme", "k1"));
        verify(ledger).adjust(cid, -500, "Hatalı yükleme", "admin-1", "k1");
    }

    @Test
    void internalHoldCommitRelease() {
        UUID order = UUID.randomUUID();
        controller.hold(new LoyaltyController.HoldRequest(uid, order, 1_000, new BigDecimal("500"), "TRY"));
        verify(ledger).hold(uid, order, 1_000, new BigDecimal("500"), "TRY");
        when(ledger.commit(order)).thenReturn(Optional.empty());
        when(ledger.release(order)).thenReturn(Optional.empty());
        assertThat(controller.commit(order).getStatusCode().is2xxSuccessful()).isTrue();
        assertThat(controller.release(order).getStatusCode().is2xxSuccessful()).isTrue();
    }

    @Test
    void returnsUseTheRefundShare() {
        UUID order = UUID.randomUUID(), item = UUID.randomUUID();
        when(ledger.returnPoints(any(), any(), anyInt(), any(), any(), any())).thenReturn(Optional.empty());
        controller.giveBack(order, new LoyaltyController.ReturnRequest(item, 600, new BigDecimal("50"), new BigDecimal("100"), null));
        verify(ledger).returnPoints(order, item, 600, new BigDecimal("50"), new BigDecimal("100"), null);
    }
}
