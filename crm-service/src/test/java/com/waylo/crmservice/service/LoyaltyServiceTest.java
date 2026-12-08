package com.waylo.crmservice.service;

import com.waylo.crmservice.domain.Customer;
import com.waylo.crmservice.domain.CustomerTier;
import com.waylo.crmservice.domain.LoyaltyTransaction;
import com.waylo.crmservice.repository.CustomerRepository;
import com.waylo.crmservice.repository.LoyaltyTransactionRepository;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** LOYALTY-CONTRACT.md 2: earning on redemption, once per item, from what was actually paid. */
class LoyaltyServiceTest {
    CustomerRepository customers = mock(CustomerRepository.class);
    LoyaltyTransactionRepository repo = mock(LoyaltyTransactionRepository.class);
    List<LoyaltyTransaction> rows = new ArrayList<>();
    UUID cid = UUID.randomUUID(), item = UUID.randomUUID(), order = UUID.randomUUID();
    Customer c = new Customer();

    LoyaltyService svc(String ppt, int silver, int gold, int plat) {
        c.setId(cid);
        when(customers.findById(cid)).thenReturn(Optional.of(c));
        when(customers.findByIdForUpdate(cid)).thenReturn(Optional.of(c));
        when(repo.saveAndFlush(any(LoyaltyTransaction.class))).thenAnswer(inv -> { rows.add(inv.getArgument(0)); return inv.getArgument(0); });
        when(repo.findByIdempotencyKey(any())).thenAnswer(inv -> rows.stream()
                .filter(r -> r.getIdempotencyKey().equals(inv.getArgument(0))).findFirst());
        return new LoyaltyService(customers, new LoyaltyLedger(customers, repo, 90), new BigDecimal(ppt), silver, gold, plat);
    }

    @Test void disabledByDefault_awardsNothing() {
        LoyaltyService s = svc("0", 0, 0, 0);
        assertThat(s.isEnabled()).isFalse();
        assertThat(s.awardForRedeemedItem(order, item, cid, "TRY", new BigDecimal("1000"))).isZero();
        assertThat(rows).isEmpty();
    }

    @Test void couponPaidZeroItem_writesNoEarnRow() {
        LoyaltyService s = svc("1", 0, 0, 0);
        assertThat(s.awardForRedeemedItem(order, item, cid, "TRY", new BigDecimal("0.00"))).isZero();
        assertThat(s.awardForRedeemedItem(order, UUID.randomUUID(), cid, "TRY", new BigDecimal("0.99"))).isZero();
        assertThat(rows).isEmpty();
        assertThat(c.getLoyaltyPoints()).isZero();
    }

    @Test void onePointPerTry_floorOfWhatWasPaid() {
        LoyaltyService s = svc("1", 0, 0, 0);
        // paid after a campaign discount and after 1.000 points (10 TL): 990,99 TL -> 990 points
        assertThat(s.awardForRedeemedItem(order, item, cid, "TRY", new BigDecimal("990.99"))).isEqualTo(990);
        assertThat(c.getLoyaltyPoints()).isEqualTo(990);
        assertThat(rows).singleElement().satisfies(r -> {
            assertThat(r.getType()).isEqualTo(LoyaltyTransaction.Type.EARN);
            assertThat(r.getOrderId()).isEqualTo(order);
            assertThat(r.getOrderItemId()).isEqualTo(item);
        });
    }

    @Test void enabled_awardsPoints_andTierOnlyWhenThresholdConfigured() {
        LoyaltyService s = svc("0.5", 100, 0, 0);
        assertThat(s.awardForRedeemedItem(order, item, cid, "TRY", new BigDecimal("300"))).isEqualTo(150);
        assertThat(c.getLoyaltyPoints()).isEqualTo(150);
        assertThat(c.getTier()).isEqualTo(CustomerTier.SILVER);
    }

    @Test void tiersDisabledByDefault_keepsBronze() {
        LoyaltyService s = svc("1", 0, 0, 0);
        s.awardForRedeemedItem(order, item, cid, "TRY", new BigDecimal("5000"));
        assertThat(c.getTier()).isEqualTo(CustomerTier.BRONZE);
    }

    @Test void duplicateItem_isNotAwardedTwice() {
        LoyaltyService s = svc("1", 0, 0, 0);
        assertThat(s.awardForRedeemedItem(order, item, cid, "TRY", new BigDecimal("10"))).isEqualTo(10);
        assertThat(s.awardForRedeemedItem(order, item, cid, "TRY", new BigDecimal("10"))).isZero();
        assertThat(c.getLoyaltyPoints()).isEqualTo(10);
    }

    @Test void nonTryCurrency_ignored() {
        LoyaltyService s = svc("1", 0, 0, 0);
        assertThat(s.awardForRedeemedItem(order, item, cid, "USD", new BigDecimal("10"))).isZero();
    }

    @Test void inactiveCustomer_earnsNothing() {
        LoyaltyService s = svc("1", 0, 0, 0);
        c.setActive(false);
        assertThat(s.awardForRedeemedItem(order, item, cid, "TRY", new BigDecimal("10"))).isZero();
    }
}
