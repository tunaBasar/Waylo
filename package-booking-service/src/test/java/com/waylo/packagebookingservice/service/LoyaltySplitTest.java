package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.client.LoyaltyClient;
import com.waylo.packagebookingservice.client.PricingClient;
import com.waylo.packagebookingservice.domain.OrderItem;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** LOYALTY-CONTRACT.md 3.3/3.4/4.1: "Puan indirimi" split, PLATFORM funding, hold/commit/release/return calls. */
class LoyaltySplitTest {

    private static PricingApplier.Priced p(String net) {
        return PricingApplier.Priced.none(new BigDecimal(net));
    }

    @Test
    void pointsAreSpreadByItemAmount_remainderToTheLargest_andSumExactly() {
        var shares = LoyaltySplit.split(List.of(p("300.00"), p("700.00")), 1_250);
        assertThat(shares.get(0).points()).isEqualTo(375);
        assertThat(shares.get(1).points()).isEqualTo(875);
        assertThat(shares.get(0).discount().add(shares.get(1).discount())).isEqualByComparingTo("12.50");
    }

    @Test
    void partnerFundedItemTakesNoShare() {
        var partner = new PricingApplier.Priced(new BigDecimal("100.00"), new BigDecimal("10.00"), "PARTNER", new BigDecimal("90.00"), null, "X");
        var shares = LoyaltySplit.split(List.of(partner, p("400.00")), 1_000);
        assertThat(shares.get(0).points()).isZero();
        assertThat(shares.get(1).points()).isEqualTo(1_000);
        assertThat(LoyaltySplit.eligibleTotal(List.of(partner, p("400.00")))).isEqualByComparingTo("400.00");
    }

    @Test
    void applyMakesItAPlatformDiscount_soGrossMinusDiscountStaysTheNet() {
        var item = LoyaltySplit.apply(p("700.00"), new LoyaltySplit.Share(875, new BigDecimal("8.75")));
        assertThat(item.fundedBy()).isEqualTo("PLATFORM");
        assertThat(item.discount()).isEqualByComparingTo("8.75");
        assertThat(item.net()).isEqualByComparingTo("691.25");
        assertThat(item.gross().subtract(item.discount())).isEqualByComparingTo(item.net());
    }

    @Test
    void noPointsNoChange() {
        var shares = LoyaltySplit.split(List.of(p("100.00")), 0);
        assertThat(shares.get(0).points()).isZero();
        assertThat(LoyaltySplit.apply(p("100.00"), shares.get(0)).net()).isEqualByComparingTo("100.00");
    }

    @Test
    void applierHoldsCommitsReleasesAndReturnsTheRefundedShare() {
        LoyaltyClient client = mock(LoyaltyClient.class);
        PricingApplier applier = new PricingApplier(mock(PricingClient.class));
        applier.setLoyaltyClient(client);
        UUID customer = UUID.randomUUID(), order = UUID.randomUUID();

        applier.holdLoyalty(customer, order, 1_200, new BigDecimal("1000.00"), "TRY");
        verify(client).hold(new LoyaltyClient.HoldRequest(customer, order, 1_200, new BigDecimal("1000.00"), "TRY"));
        applier.commitLoyalty(order);
        verify(client).commit(order);
        applier.release(order);
        verify(client).release(order);

        OrderItem item = new OrderItem();
        item.setId(UUID.randomUUID());
        item.setUnitAmount(new BigDecimal("100.00"));
        item.setQuantity(1);
        item.setLoyaltyPoints(600);
        applier.returnLoyalty(order, item, new BigDecimal("50.00"));
        verify(client).giveBack(order, new LoyaltyClient.ReturnRequest(item.getId(), 600, new BigDecimal("50.00"),
                new BigDecimal("100.00"), item.getId().toString()));

        applier.returnLoyalty(order, item, BigDecimal.ZERO); // 0 TL refund gives no points
        verify(client, times(1)).giveBack(any(), any());
    }

    @Test
    void crmDownNeverBreaksReleaseOrCommit() {
        LoyaltyClient client = mock(LoyaltyClient.class);
        when(client.release(any())).thenThrow(new RuntimeException("down"));
        when(client.commit(any())).thenThrow(new RuntimeException("down"));
        PricingApplier applier = new PricingApplier(mock(PricingClient.class));
        applier.setLoyaltyClient(client);
        applier.release(UUID.randomUUID());
        applier.commitLoyalty(UUID.randomUUID());
    }
}
