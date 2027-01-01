package com.waylo.paymentservice.service;

import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** SPLIT-BILL-CONTRACT.md 7.1 / PERSONA-FIXES-CONTRACT.md 12.10: the exact share allocation (pure math). */
class ShareAllocationTest {

    static final UUID A = UUID.fromString("00000000-0000-0000-0000-00000000000a");
    static final UUID B = UUID.fromString("00000000-0000-0000-0000-00000000000b");
    static final UUID C = UUID.fromString("00000000-0000-0000-0000-00000000000c");
    static final BigDecimal KURUS = new BigDecimal("0.01");

    static BigDecimal d(String v) { return new BigDecimal(v); }

    static ShareAllocation.Item item(UUID id, String amount, String supplier, String platformCost) {
        return new ShareAllocation.Item(id, d(amount), d(supplier), d(platformCost));
    }

    static ShareAllocation.Part part(UUID id, String amount, String supplier, String platformCost) {
        return new ShareAllocation.Part(id, d(amount), d(supplier), d(platformCost));
    }

    static BigDecimal total(List<ShareAllocation.Item> items) {
        return items.stream().map(ShareAllocation.Item::amount).reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    /** Equal shares as package-booking makes them: each rounded down to kuruş, the remainder on the owner (first). */
    static List<BigDecimal> equalShares(BigDecimal total, int people) {
        BigDecimal each = total.divide(BigDecimal.valueOf(people), 2, RoundingMode.DOWN);
        List<BigDecimal> out = new ArrayList<>();
        out.add(total.subtract(each.multiply(BigDecimal.valueOf(people - 1))));
        for (int i = 1; i < people; i++) out.add(each);
        return out;
    }

    static BigDecimal partOf(List<ShareAllocation.Part> row, UUID itemId) {
        return row.stream().filter(p -> p.orderItemId().equals(itemId)).map(ShareAllocation.Part::amount).findFirst()
                .orElse(BigDecimal.ZERO);
    }

    /**
     * Allocates every share (amounts in canonical share order) and checks row sums, column sums, positive parts, scale 2 and
     * the supplier bound of 12.10 (supplier part <= part + platform cost part + 0.02 while the item's supplier amount is at
     * most its amount plus platform cost).
     */
    static List<List<ShareAllocation.Part>> tile(List<ShareAllocation.Item> items, List<BigDecimal> shares) {
        List<List<ShareAllocation.Part>> rows = new ArrayList<>();
        BigDecimal offset = d("0.00");
        for (BigDecimal s : shares) {
            List<ShareAllocation.Part> parts = ShareAllocation.allocate(offset, s, items);
            assertThat(parts.stream().map(p -> p.amount().add(p.serviceFee())).reduce(BigDecimal.ZERO, BigDecimal::add))
                    .as("row sum of share %s", s).isEqualByComparingTo(s);
            assertThat(parts).allSatisfy(p -> {
                assertThat(p.amount().signum()).isPositive();
                assertThat(p.amount().scale()).isEqualTo(2);
                assertThat(p.supplier().signum()).isGreaterThanOrEqualTo(0);
                assertThat(p.supplier().scale()).isEqualTo(2);
                assertThat(p.platformCost().signum()).isGreaterThanOrEqualTo(0);
                assertThat(p.commission()).isEqualByComparingTo(p.amount().add(p.platformCost()).subtract(p.supplier()));
                ShareAllocation.Item i = items.stream().filter(x -> x.orderItemId().equals(p.orderItemId())).findFirst().orElseThrow();
                if (i.supplier().compareTo(i.amount().add(i.platformCost())) <= 0) {
                    assertThat(p.supplier().subtract(p.amount()).subtract(p.platformCost()))
                            .as("supplier excess of %s", p).isLessThanOrEqualTo(ShareAllocation.MAX_SUPPLIER_EXCESS);
                }
            });
            rows.add(parts);
            offset = offset.add(s);
        }
        Map<UUID, BigDecimal[]> columns = new HashMap<>();
        rows.stream().flatMap(List::stream).forEach(p -> {
            BigDecimal[] c = columns.computeIfAbsent(p.orderItemId(), k -> new BigDecimal[]{BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO});
            c[0] = c[0].add(p.amount());
            c[1] = c[1].add(p.supplier());
            c[2] = c[2].add(p.platformCost());
            c[3] = c[3].add(p.serviceFee());
        });
        for (ShareAllocation.Item i : items) {
            if (i.amount().signum() == 0 && i.fee().signum() == 0) continue;
            BigDecimal[] c = columns.get(i.orderItemId());
            assertThat(c[0]).as("charged column of %s", i.orderItemId()).isEqualByComparingTo(i.amount());
            assertThat(c[1]).as("supplier column of %s", i.orderItemId()).isEqualByComparingTo(i.supplier());
            assertThat(c[2]).as("platform cost column of %s", i.orderItemId()).isEqualByComparingTo(i.platformCost());
            assertThat(c[3]).as("service fee column of %s", i.orderItemId()).isEqualByComparingTo(i.fee());
        }
        return rows;
    }

    static List<List<ShareAllocation.Part>> tile(List<ShareAllocation.Item> items, String... shares) {
        return tile(items, java.util.Arrays.stream(shares).map(BigDecimal::new).toList());
    }

    static BigDecimal money(Random r, int minKurus, int maxKurus) {
        return BigDecimal.valueOf(minKurus + r.nextInt(maxKurus - minKurus + 1), 2);
    }

    @Test
    void randomOrders_rowsColumnsAndSupplierBoundExact_everyPayerHisProportion() {
        Random r = new Random(20261231L);
        int proportionalCases = 0;
        for (int round = 0; round < 3000; round++) {
            int people = 2 + r.nextInt(4);
            int count = 1 + r.nextInt(8);
            List<ShareAllocation.Item> items = new ArrayList<>();
            for (int j = 0; j < count; j++) {
                BigDecimal amount = money(r, 100, 2_000_000);
                BigDecimal platformCost = r.nextBoolean() ? BigDecimal.ZERO.setScale(2) : money(r, 0, amount.unscaledValue().intValue());
                BigDecimal supplier = money(r, 0, amount.add(platformCost).unscaledValue().intValue());
                items.add(new ShareAllocation.Item(UUID.randomUUID(), amount, supplier, platformCost));
            }
            BigDecimal t = total(items);
            List<BigDecimal> shares = equalShares(t, people);
            List<List<ShareAllocation.Part>> rows = tile(items, shares);
            assertThat(ShareAllocation.proportional(t, items)).isTrue(); // items of at least 1.00 never fall back
            proportionalCases++;
            for (ShareAllocation.Item i : items) {
                for (int k = 0; k < people; k++) {
                    // cancelling item i gives payer k his proportion item x share / total, within 2 kuruş
                    BigDecimal exact = i.amount().multiply(shares.get(k)).divide(t, 10, RoundingMode.HALF_EVEN);
                    assertThat(partOf(rows.get(k), i.orderItemId()).subtract(exact).abs()).isLessThan(new BigDecimal("0.02"));
                }
            }
        }
        assertThat(proportionalCases).isEqualTo(3000);
    }

    /** D145 weighted shares as package-booking SplitService.weightedShares makes them (index 0 the owner takes the rest). */
    static List<BigDecimal> weightedShares(BigDecimal t, List<Integer> parts) {
        int sum = parts.stream().mapToInt(Integer::intValue).sum();
        List<BigDecimal> out = new ArrayList<>();
        out.add(null);
        BigDecimal given = BigDecimal.ZERO;
        for (int i = 1; i < parts.size(); i++) {
            BigDecimal e = t.multiply(BigDecimal.valueOf(parts.get(i))).divide(BigDecimal.valueOf(sum), 2, RoundingMode.DOWN);
            out.add(e);
            given = given.add(e);
        }
        out.set(0, t.subtract(given));
        return out;
    }

    @Test
    void weightedShares_D145_partsSumAtMostTen_everyShareOnEveryColumnExactly() {
        // Sum of parts <= 10 keeps every share >= floor(T/10), the MAX_PEOPLE guarantee proportional() relies on.
        Random r = new Random(145L);
        for (int round = 0; round < 3000; round++) {
            int people = 2 + r.nextInt(9);
            List<Integer> parts = new ArrayList<>();
            int left = 10;
            for (int k = 0; k < people; k++) {
                int room = left - (people - k - 1);
                int p = 1 + r.nextInt(Math.min(9, room));
                parts.add(p);
                left -= p;
            }
            int count = 1 + r.nextInt(6);
            List<ShareAllocation.Item> items = new ArrayList<>();
            for (int j = 0; j < count; j++) {
                BigDecimal amount = money(r, 100, 2_000_000);
                BigDecimal fee = r.nextBoolean() ? BigDecimal.ZERO.setScale(2) : money(r, 100, 50_000);
                items.add(new ShareAllocation.Item(UUID.randomUUID(), amount, money(r, 0, amount.unscaledValue().intValue()),
                        BigDecimal.ZERO.setScale(2), fee));
            }
            BigDecimal t = total(items).add(items.stream().map(ShareAllocation.Item::fee).reduce(BigDecimal.ZERO, BigDecimal::add));
            List<BigDecimal> shares = weightedShares(t, parts);
            assertThat(ShareAllocation.proportional(t, items)).isTrue();
            BigDecimal offset = BigDecimal.ZERO.setScale(2);
            List<List<ShareAllocation.Part>> rows = new ArrayList<>();
            for (BigDecimal sh : shares) {
                rows.add(ShareAllocation.allocate(offset, sh, items));
                offset = offset.add(sh);
            }
            for (ShareAllocation.Item i : items) {
                BigDecimal col = BigDecimal.ZERO;
                for (int k = 0; k < shares.size(); k++) {
                    BigDecimal part = partOf(rows.get(k), i.orderItemId());
                    assertThat(part.signum()).isPositive(); // every payer on every item
                    BigDecimal exact = i.amount().multiply(shares.get(k)).divide(t, 10, RoundingMode.HALF_EVEN);
                    assertThat(part.subtract(exact).abs()).isLessThan(new BigDecimal("0.02"));
                    col = col.add(part);
                }
                assertThat(col).isEqualByComparingTo(i.amount());
            }
        }
    }

    @Test
    void equalShares_getEqualRefundsOfEveryItem() {
        Random r = new Random(7L);
        for (int round = 0; round < 2000; round++) {
            int people = 2 + r.nextInt(4);
            List<ShareAllocation.Item> items = new ArrayList<>();
            for (int j = 0, n = 1 + r.nextInt(8); j < n; j++) {
                BigDecimal amount = money(r, 100, 2_000_000);
                items.add(new ShareAllocation.Item(UUID.randomUUID(), amount, amount, BigDecimal.ZERO.setScale(2)));
            }
            List<ShareAllocation.Item> canonical = ShareAllocation.canonical(items);
            List<List<ShareAllocation.Part>> rows = tile(items, equalShares(total(items), people));
            for (int j = 0; j < canonical.size(); j++) {
                UUID id = canonical.get(j).orderItemId();
                List<BigDecimal> refunds = rows.subList(1, people).stream().map(row -> partOf(row, id)).toList(); // equal ones
                BigDecimal spread = refunds.stream().max(BigDecimal::compareTo).orElseThrow()
                        .subtract(refunds.stream().min(BigDecimal::compareTo).orElseThrow());
                // first and last canonical item: one kuruş; an item in the middle: two (one per rounded bound)
                boolean edge = j == 0 || j == canonical.size() - 1;
                assertThat(spread).as("item %s of %s", j, canonical.size()).isLessThanOrEqualTo(edge ? KURUS : new BigDecimal("0.02"));
            }
        }
    }

    @Test
    void liveCase_twoEqualShares_hotelAndTwoBuses_eachPayerOnEveryItem() {
        // 31.12: 152.50 in two shares of 76.25; the tiling put the friend's share wholly on the hotel
        List<ShareAllocation.Item> items = List.of(item(A, "112.50", "101.25", "0"), item(B, "20.00", "18.00", "0"),
                item(C, "20.00", "18.00", "0"));
        List<List<ShareAllocation.Part>> rows = tile(items, "76.25", "76.25");
        assertThat(rows.get(0)).containsExactly(part(A, "56.25", "50.62", "0.00"), part(B, "10.00", "9.00", "0.00"),
                part(C, "10.00", "9.00", "0.00"));
        assertThat(rows.get(1)).containsExactly(part(A, "56.25", "50.63", "0.00"), part(B, "10.00", "9.00", "0.00"),
                part(C, "10.00", "9.00", "0.00"));
    }

    @Test
    void equalSharesWithRemainder_overTwoItems_exactParts() {
        List<List<ShareAllocation.Part>> rows = tile(List.of(item(B, "40.00", "36.00", "0"), item(A, "60.00", "54.00", "0")),
                "33.34", "33.33", "33.33");
        // canonical item order is A then B, whatever the input order; F(x, y) = floor(x y / 100)
        assertThat(rows.get(0)).containsExactly(part(A, "20.00", "18.00", "0.00"), part(B, "13.34", "12.00", "0.00"));
        assertThat(rows.get(1)).containsExactly(part(A, "20.00", "18.00", "0.00"), part(B, "13.33", "12.00", "0.00"));
        assertThat(rows.get(2)).containsExactly(part(A, "20.00", "18.00", "0.00"), part(B, "13.33", "12.00", "0.00"));
        assertThat(rows.get(0).get(1).commission()).isEqualByComparingTo("1.34");
    }

    @Test
    void oneItem_twoHalves() {
        List<List<ShareAllocation.Part>> rows = tile(List.of(item(A, "100.00", "88.50", "0")), "50.00", "50.00");
        assertThat(rows.get(0)).containsExactly(part(A, "50.00", "44.25", "0.00"));
        assertThat(rows.get(1)).containsExactly(part(A, "50.00", "44.25", "0.00"));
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
    void tinyItems_fallBackToTheTiling_forEveryShareOfTheOrderAlike() {
        // 0.07 x floor(1012.41 / 10) < 2 kuruş x 1012.41: no share may use the proportional rule
        List<ShareAllocation.Item> items = List.of(item(A, "0.07", "0.06", "0"), item(B, "999.99", "899.99", "0"),
                item(C, "12.35", "11.11", "0"));
        assertThat(ShareAllocation.proportional(total(items), items)).isFalse();
        List<String> shares = List.of("202.49", "202.48", "202.48", "202.48", "202.48");
        List<List<ShareAllocation.Part>> rows = tile(items, shares.stream().map(BigDecimal::new).toList());
        // tiling: every share takes the exact intersection of its range with the item ranges
        assertThat(rows.get(0)).containsExactly(part(A, "0.07", "0.06", "0.00"), part(B, "202.42", "182.17", "0.00"));
        assertThat(rows.get(1)).containsExactly(part(B, "202.48", "182.23", "0.00"));
        assertThat(rows.get(2)).containsExactly(part(B, "202.48", "182.24", "0.00"));
        assertThat(rows.get(3)).containsExactly(part(B, "202.48", "182.23", "0.00"));
        assertThat(rows.get(4).stream().map(ShareAllocation.Part::orderItemId).toList()).containsExactly(B, C);
        assertThat(partOf(rows.get(4), C)).isEqualByComparingTo("12.35");
        // a tiny total falls back too
        List<ShareAllocation.Item> small = List.of(item(A, "0.03", "0.02", "0"), item(B, "0.02", "0.02", "0"));
        assertThat(ShareAllocation.proportional(total(small), small)).isFalse();
        tile(small, "0.03", "0.02");
    }

    @Test
    void decision_readsTheItemsOnly_soEveryShareDecidesAlike() {
        List<ShareAllocation.Item> items = List.of(item(A, "60.00", "54.00", "0"), item(B, "40.00", "36.00", "0"));
        assertThat(ShareAllocation.proportional(total(items), items)).isTrue();
        // every share of 100.00 in three crosses both items, the tiling would give the first share item A only
        for (List<ShareAllocation.Part> row : tile(items, "33.34", "33.33", "33.33")) {
            assertThat(row.stream().map(ShareAllocation.Part::orderItemId).toList()).containsExactly(A, B);
        }
    }

    @Test
    void aShareUnderATenthOfTheOrder_isRejectedInsteadOfAWrongPart() {
        List<ShareAllocation.Item> items = List.of(item(A, "60.00", "54.00", "0"), item(B, "40.00", "36.00", "0"));
        assertThatThrownBy(() -> ShareAllocation.allocate(d("50.00"), d("0.01"), items)).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void f_isFloorAndExactAtTheTotal() {
        assertThat(ShareAllocation.f(d("33.34"), d("60.00"), d("100.00"))).isEqualTo(d("20.00"));
        assertThat(ShareAllocation.f(d("66.67"), d("60.00"), d("100.00"))).isEqualTo(d("40.00"));
        assertThat(ShareAllocation.f(d("12.34"), d("100.00"), d("100.00"))).isEqualByComparingTo("12.34");
        assertThat(ShareAllocation.f(d("1.00"), d("1.00"), d("3.00"))).isEqualTo(d("0.33"));
    }

    @Test
    void serviceFeeColumns_randomOrders_rowsAndEveryColumnExact_12_21() {
        Random r = new Random(20261231_21L);
        for (int round = 0; round < 3000; round++) {
            int people = 2 + r.nextInt(4);
            List<ShareAllocation.Item> items = new ArrayList<>();
            for (int j = 0, n = 1 + r.nextInt(8); j < n; j++) {
                BigDecimal amount = money(r, 100, 2_000_000);
                BigDecimal fee = r.nextInt(3) == 0 ? money(r, 100, 20_000) : BigDecimal.ZERO.setScale(2);
                BigDecimal supplier = money(r, 0, amount.unscaledValue().intValue());
                items.add(new ShareAllocation.Item(UUID.randomUUID(), amount, supplier, BigDecimal.ZERO.setScale(2), fee));
            }
            BigDecimal t = items.stream().map(i -> i.amount().add(i.fee())).reduce(BigDecimal.ZERO, BigDecimal::add);
            List<BigDecimal> shares = equalShares(t, people);
            List<List<ShareAllocation.Part>> rows = tile(items, shares);
            for (ShareAllocation.Item i : items) {
                for (int k = 0; k < people; k++) {
                    // every payer pays his proportion of every fee, within 2 kuruş
                    BigDecimal exact = i.fee().multiply(shares.get(k)).divide(t, 10, RoundingMode.HALF_EVEN);
                    BigDecimal fee = rows.get(k).stream().filter(p -> p.orderItemId().equals(i.orderItemId()))
                            .map(ShareAllocation.Part::serviceFee).findFirst().orElse(BigDecimal.ZERO);
                    assertThat(fee.subtract(exact).abs()).isLessThan(new BigDecimal("0.02"));
                }
            }
        }
    }

    @Test
    void liveCase_flightWithServiceFee_twoShares_12_21() {
        // 31.12: flight 1.670,00 + fee 49,00 = 1.719,00 in two shares of 859,50; the second share was rejected before
        List<ShareAllocation.Item> items = List.of(new ShareAllocation.Item(A, d("1670.00"), d("1670.00"), d("0.00"), d("49.00")));
        List<List<ShareAllocation.Part>> rows = tile(items, "859.50", "859.50");
        assertThat(rows.get(0)).containsExactly(new ShareAllocation.Part(A, d("835.00"), d("835.00"), d("0.00"), d("24.50")));
        assertThat(rows.get(1)).containsExactly(new ShareAllocation.Part(A, d("835.00"), d("835.00"), d("0.00"), d("24.50")));
        assertThatThrownBy(() -> ShareAllocation.allocate(d("859.50"), d("859.51"), items)).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void tinyFee_fallsBackToTheTiling_feeColumnTiledLikeAnItem() {
        List<ShareAllocation.Item> items = List.of(new ShareAllocation.Item(A, d("100.00"), d("90.00"), d("0.00"), d("0.03")));
        assertThat(ShareAllocation.proportional(d("100.03"), items)).isFalse();
        List<List<ShareAllocation.Part>> rows = tile(items, "50.02", "50.01");
        assertThat(rows.get(0)).containsExactly(new ShareAllocation.Part(A, d("50.02"), d("45.01"), d("0.00"), d("0.00")));
        assertThat(rows.get(1)).containsExactly(new ShareAllocation.Part(A, d("49.98"), d("44.99"), d("0.00"), d("0.03")));
    }

    @Test
    void cumulative_ofTheTiling_isFloorInsideAndExactAtTheEnd() {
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
