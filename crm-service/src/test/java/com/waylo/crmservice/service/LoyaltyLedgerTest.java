package com.waylo.crmservice.service;

import com.waylo.crmservice.domain.Customer;
import com.waylo.crmservice.domain.LoyaltyTransaction;
import com.waylo.crmservice.domain.LoyaltyTransaction.Type;
import com.waylo.crmservice.exception.BusinessRuleException;
import com.waylo.crmservice.exception.InvalidRequestException;
import com.waylo.crmservice.repository.CustomerRepository;
import com.waylo.crmservice.repository.LoyaltyTransactionRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** LOYALTY-CONTRACT.md 1, 3.1, 3.4, 4, 5 against an in-memory ledger (DB locking is covered by LoyaltyLedgerConcurrencyIT). */
class LoyaltyLedgerTest {

    private final CustomerRepository customers = mock(CustomerRepository.class);
    private final LoyaltyTransactionRepository repo = mock(LoyaltyTransactionRepository.class);
    private final LoyaltyLedger ledger = new LoyaltyLedger(customers, repo, 90);
    private final List<LoyaltyTransaction> rows = new ArrayList<>();
    private final UUID cid = UUID.randomUUID();
    private final UUID order = UUID.randomUUID();
    private Customer c;

    @BeforeEach
    void setUp() {
        c = new Customer();
        c.setId(cid);
        c.setLoyaltyPoints(5_000);
        when(customers.findByIdForUpdate(cid)).thenReturn(Optional.of(c));
        when(customers.findById(cid)).thenReturn(Optional.of(c));
        when(repo.saveAndFlush(any(LoyaltyTransaction.class))).thenAnswer(inv -> { rows.add(inv.getArgument(0)); return inv.getArgument(0); });
        when(repo.findByIdempotencyKey(any())).thenAnswer(inv -> rows.stream()
                .filter(r -> r.getIdempotencyKey().equals(inv.getArgument(0))).findFirst());
        when(repo.findByOrderIdOrderByCreatedAtAsc(any())).thenAnswer(inv -> rows.stream()
                .filter(r -> inv.getArgument(0).equals(r.getOrderId())).toList());
    }

    // ---- 3.1 value, steps and cap ------------------------------------------------------------------------------

    @Test
    void capIsHalfTheTotalInWholeSteps() {
        assertThat(LoyaltyLedger.capFor(new BigDecimal("25.98"))).isEqualTo(1_200); // 12,99 TL -> 1.200 points
        assertThat(LoyaltyLedger.capFor(new BigDecimal("1000.00"))).isEqualTo(50_000);
        assertThat(LoyaltyLedger.capFor(new BigDecimal("1.99"))).isZero();
        assertThat(LoyaltyLedger.capFor(null)).isZero();
        assertThat(LoyaltyLedger.valueOf(1_250)).isEqualByComparingTo("12.50");
    }

    @Test
    void quoteUsesBalanceCapAndSteps() {
        c.setLoyaltyPoints(1_250);
        var q = ledger.quote(cid, new BigDecimal("1000.00"), "TRY");
        assertThat(q.maxPoints()).isEqualTo(1_200);
        assertThat(q.maxDiscount()).isEqualByComparingTo("12.00");
        assertThat(ledger.quote(cid, new BigDecimal("10.00"), "TRY").maxPoints()).isEqualTo(500);
        assertThat(ledger.quote(cid, new BigDecimal("1000.00"), "EUR").maxPoints()).isZero();
    }

    @Test
    void holdRejectsBadSteps_overCap_overBalance_andForeignCurrency() {
        assertThatThrownBy(() -> ledger.hold(cid, order, 150, new BigDecimal("1000"), "TRY")).hasMessageContaining("100");
        assertThatThrownBy(() -> ledger.hold(cid, order, 600, new BigDecimal("10"), "TRY")).isInstanceOf(BusinessRuleException.class)
                .hasMessageContaining("yarısı");
        assertThatThrownBy(() -> ledger.hold(cid, order, 6_000, new BigDecimal("1000"), "TRY")).hasMessageContaining("Yeterli");
        assertThatThrownBy(() -> ledger.hold(cid, order, 100, new BigDecimal("1000"), "EUR")).hasMessageContaining("TL");
        assertThat(c.getLoyaltyPoints()).isEqualTo(5_000);
        assertThat(rows).isEmpty();
    }

    // ---- 3.4 hold / commit / release ---------------------------------------------------------------------------

    @Test
    void holdMovesPointsToHeld_andIsIdempotentPerOrder() {
        ledger.hold(cid, order, 1_000, new BigDecimal("1000"), "TRY");
        ledger.hold(cid, order, 1_000, new BigDecimal("1000"), "TRY");
        assertThat(c.getLoyaltyPoints()).isEqualTo(4_000);
        assertThat(c.getHeldPoints()).isEqualTo(1_000);
        assertThat(rows).hasSize(1);
        assertThat(rows.get(0).getType()).isEqualTo(Type.HOLD);
        assertThat(rows.get(0).getPoints()).isEqualTo(-1_000);
        assertThatThrownBy(() -> ledger.hold(cid, order, 500, new BigDecimal("1000"), "TRY")).hasMessageContaining("farklı");
    }

    @Test
    void commitSpendsTheHold_once() {
        ledger.hold(cid, order, 1_000, new BigDecimal("1000"), "TRY");
        ledger.commit(order);
        ledger.commit(order);
        assertThat(c.getHeldPoints()).isZero();
        assertThat(c.getLoyaltyPoints()).isEqualTo(4_000);
        assertThat(rows.stream().filter(r -> r.getType() == Type.COMMIT)).hasSize(1);
        assertThat(ledger.release(order)).isEmpty(); // a committed hold is never released
        assertThat(c.getLoyaltyPoints()).isEqualTo(4_000);
    }

    @Test
    void historyCommitRowCarriesTheHoldsPoints_evenWhenTheHoldIsOnAnotherPage() {
        ledger.hold(cid, order, 1_000, new BigDecimal("1000"), "TRY");
        ledger.commit(order);
        LoyaltyTransaction commit = rows.stream().filter(r -> r.getType() == Type.COMMIT).findFirst().orElseThrow();
        assertThat(commit.getPoints()).isZero(); // the stored row still has no balance effect
        when(repo.findByCustomerIdOrderByCreatedAtDesc(any(), any()))
                .thenReturn(new org.springframework.data.domain.PageImpl<>(List.of(commit))); // the HOLD row is not on this page
        var page = ledger.history(cid, 0, 1);
        assertThat(page).hasSize(1);
        assertThat(page.get(0).type()).isEqualTo(Type.COMMIT);
        assertThat(page.get(0).points()).isEqualTo(-1_000);
    }

    @Test
    void releaseGivesTheHoldBack_once_andBlocksALaterCommit() {
        ledger.hold(cid, order, 1_000, new BigDecimal("1000"), "TRY");
        ledger.release(order);
        ledger.release(order);
        assertThat(c.getLoyaltyPoints()).isEqualTo(5_000);
        assertThat(c.getHeldPoints()).isZero();
        assertThat(rows.stream().filter(r -> r.getType() == Type.RELEASE)).hasSize(1);
        assertThatThrownBy(() -> ledger.commit(order)).isInstanceOf(BusinessRuleException.class);
    }

    @Test
    void noHoldMeansNothingToCommitOrRelease() {
        assertThat(ledger.commit(UUID.randomUUID())).isEmpty();
        assertThat(ledger.release(UUID.randomUUID())).isEmpty();
    }

    // ---- 4.1 proportional return -------------------------------------------------------------------------------

    @Test
    void proportionalIsFloored_andZeroRefundGivesNothing() {
        assertThat(LoyaltyLedger.proportional(1_000, new BigDecimal("33.33"), new BigDecimal("100.00"))).isEqualTo(333);
        assertThat(LoyaltyLedger.proportional(1_000, BigDecimal.ZERO, new BigDecimal("100.00"))).isZero();
        assertThat(LoyaltyLedger.proportional(1_000, new BigDecimal("150"), new BigDecimal("100"))).isEqualTo(1_000);
    }

    @Test
    void returnAfterCommit_isProportional_idempotent_andCapped() {
        ledger.hold(cid, order, 1_000, new BigDecimal("1000"), "TRY");
        ledger.commit(order);
        UUID item1 = UUID.randomUUID(), item2 = UUID.randomUUID();
        ledger.returnPoints(order, item1, 600, new BigDecimal("50"), new BigDecimal("100"), null); // 300
        ledger.returnPoints(order, item1, 600, new BigDecimal("50"), new BigDecimal("100"), null); // replay
        assertThat(c.getLoyaltyPoints()).isEqualTo(4_300);
        ledger.returnPoints(order, item2, 900, new BigDecimal("100"), new BigDecimal("100"), null); // capped at 700 left
        assertThat(c.getLoyaltyPoints()).isEqualTo(5_000);
        assertThat(rows.stream().filter(r -> r.getType() == Type.RETURN).mapToInt(LoyaltyTransaction::getPoints).sum()).isEqualTo(1_000);
    }

    @Test
    void zeroTlRefundReturnsNoPoints_andUncommittedReturnsNothing() {
        ledger.hold(cid, order, 1_000, new BigDecimal("1000"), "TRY");
        assertThat(ledger.returnPoints(order, UUID.randomUUID(), 1_000, new BigDecimal("100"), new BigDecimal("100"), null)).isEmpty();
        ledger.commit(order);
        assertThat(ledger.returnPoints(order, UUID.randomUUID(), 1_000, BigDecimal.ZERO, new BigDecimal("100"), null)).isEmpty();
        assertThat(c.getLoyaltyPoints()).isEqualTo(4_000);
    }

    // ---- 2 / 4.2 earn and reversal -----------------------------------------------------------------------------

    @Test
    void earnOncePerItem() {
        c.setActive(true);
        UUID item = UUID.randomUUID();
        assertThat(ledger.earn(cid, order, item, 980)).isPresent();
        assertThat(ledger.earn(cid, order, item, 980)).isEmpty();
        assertThat(c.getLoyaltyPoints()).isEqualTo(5_980);
    }

    @Test
    void reversalTakesTheBalanceToZeroAndNotesTheShortfall() {
        c.setActive(true);
        UUID item = UUID.randomUUID();
        ledger.earn(cid, order, item, 980);
        c.setLoyaltyPoints(500); // spent in the meantime
        var r = ledger.reverse(item).orElseThrow();
        assertThat(c.getLoyaltyPoints()).isZero();
        assertThat(r.points()).isEqualTo(-500);
        assertThat(r.note()).contains("480");
        assertThat(ledger.reverse(item).orElseThrow().id()).isEqualTo(r.id()); // idempotent
        assertThat(c.getLoyaltyPoints()).isZero();
    }

    // ---- 5 admin adjustment ------------------------------------------------------------------------------------

    @Test
    void adjustmentNeedsAReason_andNeverGoesBelowZero() {
        assertThatThrownBy(() -> ledger.adjust(cid, 100, " ", "admin", null)).isInstanceOf(InvalidRequestException.class);
        assertThatThrownBy(() -> ledger.adjust(cid, 0, "x", "admin", null)).isInstanceOf(InvalidRequestException.class);
        assertThatThrownBy(() -> ledger.adjust(cid, -5_001, "Hatalı yükleme", "admin", null)).isInstanceOf(BusinessRuleException.class);
        var e = ledger.adjust(cid, -1_000, "Hatalı yükleme", "admin", "req-1");
        ledger.adjust(cid, -1_000, "Hatalı yükleme", "admin", "req-1"); // replay of the same request
        assertThat(c.getLoyaltyPoints()).isEqualTo(4_000);
        assertThat(e.type()).isEqualTo(Type.ADJUST);
        assertThat(rows.get(0).getNote()).isEqualTo("Hatalı yükleme");
        assertThat(rows.get(0).getCreatedBy()).isEqualTo("admin");
    }
}
