package com.waylo.paymentservice.service;

import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** SPLIT-BILL-CONTRACT.md 7.1: the exact share allocation (pure math). */
class ShareAllocationTest {

    static final UUID A = UUID.fromString("00000000-0000-0000-0000-00000000000a");
    static final UUID B = UUID.fromString("00000000-0000-0000-0000-00000000000b");
    static final UUID C = UUID.fromString("00000000-0000-0000-0000-00000000000c");

    static BigDecimal d(String v) { return new BigDecimal(v); }

    static ShareAllocation.Item item(UUID id, String amount, String supplier, String platformCost) {
        return new ShareAllocation.Item(id, d(amount), d(supplier), d(platformCost));
    }

    static ShareAllocation.Part part(UUID id, String amount, String supplier, String platformCost) {
        return new ShareAllocation.Part(id, d(amount), d(supplier), d(platformCost));
    }

    /** Allocates every share (amounts in canonical share order) and checks row sums, column sums and non-negative parts. */
    static List<List<ShareAllocation.Part>> tile(List<ShareAllocation.Item> items, String... shares) {
        List<List<ShareAllocation.Part>> rows = new ArrayList<>();
        BigDecimal offset = d("0.00");
        for (String s : shares) {
            List<ShareAllocation.Part> parts = ShareAllocation.allocate(offset, d(s), items);
            assertThat(parts.stream().map(ShareAllocation.Part::amount).reduce(BigDecimal.ZERO, BigDecimal::add))
                    .as("row sum of share %s", s).isEqualByComparingTo(s);
            assertThat(parts).allSatisfy(p -> {
                assertThat(p.amount().signum()).isPositive();
                assertThat(p.amount().scale()).isEqualTo(2);
                assertThat(p.supplier().signum()).isGreaterThanOrEqualTo(0);
                assertThat(p.supplier().scale()).isEqualTo(2);
                assertThat(p.platformCost().signum()).isGreaterThanOrEqualTo(0);
                assertThat(p.commission()).isEqualByComparingTo(p.amount().add(p.platformCost()).subtract(p.supplier()));
            });
            rows.add(parts);
            offset = offset.add(d(s));
        }
        Map<UUID, BigDecimal[]> columns = new HashMap<>();
        rows.stream().flatMap(List::stream).forEach(p -> {
            BigDecimal[] c = columns.computeIfAbsent(p.orderItemId(), k -> new BigDecimal[]{BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO});
            c[0] = c[0].add(p.amount());
            c[1] = c[1].add(p.supplier());
            c[2] = c[2].add(p.platformCost());
        });
        for (ShareAllocation.Item i : items) {
            BigDecimal[] c = columns.get(i.orderItemId());
            assertThat(c[0]).as("charged column of %s", i.orderItemId()).isEqualByComparingTo(i.amount());
            assertThat(c[1]).as("supplier column of %s", i.orderItemId()).isEqualByComparingTo(i.supplier());
            assertThat(c[2]).as("platform cost column of %s", i.orderItemId()).isEqualByComparingTo(i.platformCost());
        }
        return rows;
    }

    @Test
    void equalSharesWithRemainder_overTwoItems_exactParts() {
        List<List<ShareAllocation.Part>> rows = tile(List.of(item(B, "40.00", "36.00", "0"), item(A, "60.00", "54.00", "0")),
                "33.34", "33.33", "33.33");
        // canonical item order is A then B, whatever the input order
        assertThat(rows.get(0)).containsExactly(part(A, "33.34", "30.00", "0.00"));
        assertThat(rows.get(1)).containsExactly(part(A, "26.66", "24.00", "0.00"), part(B, "6.67", "6.00", "0.00"));
        assertThat(rows.get(2)).containsExactly(part(B, "33.33", "30.00", "0.00"));
        assertThat(rows.get(1).get(0).commission()).isEqualByComparingTo("2.66");
    }

    @Test
    void equalSharesWithRemainder_overThreeItems_notAlignedWithItems() {
        tile(List.of(item(A, "33.33", "29.99", "0"), item(B, "33.33", "30.00", "0"), item(C, "33.34", "29.73", "0")),
                "33.34", "33.33", "33.33");
        tile(List.of(item(A, "17.03", "15.32", "0"), item(B, "51.11", "45.99", "0"), item(C, "31.87", "28.69", "0")),
                "25.01", "25.00", "25.00", "25.00");
    }

    @Test
    void sharesNotAlignedWithItems_manyItems_manyShares() {
        tile(List.of(item(A, "0.07", "0.06", "0"), item(B, "999.99", "899.99", "0"), item(C, "12.35", "11.11", "0")),
                "101.21", "0.01", "300.00", "300.00", "311.19");
    }

    @Test
    void oneItem_twoHalves() {
        List<List<ShareAllocation.Part>> rows = tile(List.of(item(A, "100.00", "88.50", "0")), "50.00", "50.00");
        assertThat(rows.get(0)).containsExactly(part(A, "50.00", "44.25", "0.00"));
        assertThat(rows.get(1)).containsExactly(part(A, "50.00", "44.25", "0.00"));
    }

    @Test
    void aOneKurusShare_getsNonNegativeParts() {
        List<List<ShareAllocation.Part>> rows = tile(List.of(item(A, "10.00", "9.00", "0")), "5.00", "0.01", "4.99");
        assertThat(rows.get(1)).containsExactly(part(A, "0.01", "0.00", "0.00"));
        assertThat(rows.get(1).get(0).commission()).isEqualByComparingTo("0.01");
        List<List<ShareAllocation.Part>> last = tile(List.of(item(A, "10.00", "9.00", "0")), "9.99", "0.01");
        assertThat(last.get(1)).containsExactly(part(A, "0.01", "0.01", "0.00")); // S(end) = supplier exactly
    }

    @Test
    void platformFundedDiscount_isSplitByTheSameRule() {
        // charged 100.00 = gross 120.00 - platform discount 20.00; commission 12.00 on gross, supplier 108.00
        List<List<ShareAllocation.Part>> rows = tile(List.of(item(A, "100.00", "108.00", "20.00")), "33.34", "33.33", "33.33");
        assertThat(rows.get(0)).containsExactly(part(A, "33.34", "36.00", "6.66"));
        assertThat(rows.get(1)).containsExactly(part(A, "33.33", "36.00", "6.67"));
        assertThat(rows.get(2)).containsExactly(part(A, "33.33", "36.00", "6.67"));
        assertThat(rows.stream().flatMap(List::stream).map(ShareAllocation.Part::commission).reduce(BigDecimal.ZERO, BigDecimal::add))
                .isEqualByComparingTo("12.00");
        tile(List.of(item(A, "80.00", "90.00", "20.00"), item(B, "20.00", "18.00", "0")), "33.34", "33.33", "33.33");
    }

    @Test
    void cumulative_isFloorInsideAndExactAtTheEnd() {
        assertThat(ShareAllocation.cumulative(d("54.00"), d("60.00"), d("0.00"), d("60.00"), d("33.34"))).isEqualTo(d("30.00"));
        assertThat(ShareAllocation.cumulative(d("0.10"), d("0.03"), d("5.00"), d("5.03"), d("5.03"))).isEqualTo(d("0.10"));
        assertThat(ShareAllocation.cumulative(d("9.00"), d("10.00"), d("0.00"), d("10.00"), d("0.00"))).isEqualTo(d("0.00"));
    }

    @Test
    void rangeOutsideTheTotal_isRejected() {
        List<ShareAllocation.Item> items = List.of(item(A, "100.00", "90.00", "0"));
        assertThatThrownBy(() -> ShareAllocation.allocate(d("70.00"), d("30.01"), items)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> ShareAllocation.allocate(d("-0.01"), d("1.00"), items)).isInstanceOf(IllegalArgumentException.class);
        assertThat(ShareAllocation.allocate(d("70.00"), d("30.00"), items)).containsExactly(part(A, "30.00", "27.00", "0.00"));
    }
}
