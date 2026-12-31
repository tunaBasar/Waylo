package com.waylo.paymentservice.service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;

/**
 * Split bill: the one exact allocation of a share over the order items (SPLIT-BILL-CONTRACT.md 7.1,
 * PERSONA-FIXES-CONTRACT.md 12.10). Pure, no state.
 * <ul>
 *   <li>Items in canonical order (ascending orderItemId string), Y_j = cumulative item amounts, T = their total.
 *       The share covers [X_(k-1), X_k) = [offset, offset + amount).</li>
 *   <li>Proportional rule: part(k, j) = F(X_k, Y_j) - F(X_(k-1), Y_j) - F(X_k, Y_(j-1)) + F(X_(k-1), Y_(j-1)),
 *       F(x, y) = floor_to_kurus(x y / T). Every row adds up to the share, every column to the item.</li>
 *   <li>Supplier part of item j = S_j(X_k) - S_j(X_(k-1)), S_j(x) = floor_to_kurus(supplier_j x / T), exact at x = T. The
 *       platform cost (platform-funded discount) is split by the same rule. Commission part = part + platform cost part -
 *       supplier part. While supplier_j <= amount_j + platformCost_j, a row's supplier part exceeds its part plus platform
 *       cost part by at most {@link #MAX_SUPPLIER_EXCESS} (its commission part is then negative, 7.4).</li>
 *   <li>Fallback: when some item is so small that a share of a tenth of the order (the smallest share the split rule can
 *       make, at most 10 people) could get a part under 2 kuruş, every share of the order keeps the tiling (the share's part
 *       of item j is the length of [offset, offset + amount) intersected with [Y_(j-1), Y_j), supplier part by the
 *       cumulative rule inside the item). The decision reads only the items, so every share of an order decides alike.</li>
 * </ul>
 */
final class ShareAllocation {

    /** At most this many people share an order (owner + 9 participants, SPLIT-BILL-CONTRACT.md 2). */
    static final int MAX_PEOPLE = 10;
    /** Documented bound of 12.10: supplier part - (part + platform cost part) of one row, proportional rule. */
    static final BigDecimal MAX_SUPPLIER_EXCESS = new BigDecimal("0.02");

    private static final BigDecimal KURUS = new BigDecimal("0.01");

    private ShareAllocation() {}

    /** One order item: charged amount, supplier amount and platform cost (platform-funded discount, else 0), all scale 2. */
    record Item(UUID orderItemId, BigDecimal amount, BigDecimal supplier, BigDecimal platformCost) {}

    /** The share's part of one item. */
    record Part(UUID orderItemId, BigDecimal amount, BigDecimal supplier, BigDecimal platformCost) {
        BigDecimal commission() { return amount.add(platformCost).subtract(supplier); }
    }

    /** Items sorted in the canonical order (ascending orderItemId string). */
    static List<Item> canonical(List<Item> items) {
        return items.stream().sorted(Comparator.comparing(i -> i.orderItemId().toString())).toList();
    }

    /**
     * The non-zero parts of the share [offset, offset + amount) over {@code items} (sorted here into the canonical order),
     * in canonical item order. Throws when the range is outside [0, total of the items].
     */
    static List<Part> allocate(BigDecimal offset, BigDecimal amount, List<Item> items) {
        BigDecimal start = offset.setScale(2, RoundingMode.UNNECESSARY);
        BigDecimal end = start.add(amount.setScale(2, RoundingMode.UNNECESSARY));
        BigDecimal total = items.stream().map(Item::amount).reduce(BigDecimal.ZERO, BigDecimal::add);
        if (start.signum() < 0 || amount.signum() <= 0 || end.compareTo(total) > 0) {
            throw new IllegalArgumentException("Share range [" + start + ", " + end + ") is outside the order total " + total);
        }
        List<Item> sorted = canonical(items);
        return proportional(total, sorted) ? proportionalParts(start, end, total, sorted) : tiledParts(start, end, sorted);
    }

    /**
     * True when every non-zero item j satisfies amount_j x floor_to_kurus(T / 10) >= 2 kuruş x T: then any share of at least
     * a tenth of T has an exact part of at least 2 kuruş of every item, so its rounded part (exact minus less than 2 kuruş)
     * is at least 1 kuruş. Depends on the items only.
     */
    static boolean proportional(BigDecimal total, List<Item> items) {
        BigDecimal smallestShare = total.divide(BigDecimal.valueOf(MAX_PEOPLE), 2, RoundingMode.FLOOR);
        BigDecimal needed = total.multiply(KURUS).multiply(BigDecimal.valueOf(2));
        return smallestShare.signum() > 0 && items.stream()
                .allMatch(i -> i.amount().signum() == 0 || i.amount().multiply(smallestShare).compareTo(needed) >= 0);
    }

    private static List<Part> proportionalParts(BigDecimal start, BigDecimal end, BigDecimal total, List<Item> items) {
        List<Part> parts = new ArrayList<>();
        BigDecimal itemStart = BigDecimal.ZERO.setScale(2);
        for (Item item : items) {
            BigDecimal itemEnd = itemStart.add(item.amount());
            BigDecimal part = f(end, itemEnd, total).subtract(f(start, itemEnd, total))
                    .subtract(f(end, itemStart, total)).add(f(start, itemStart, total));
            if (part.signum() < 0 || (part.signum() == 0 && item.amount().signum() > 0)) {
                // only a share under a tenth of the order can get here, the split rule never makes one
                throw new IllegalArgumentException("Share [" + start + ", " + end + ") is too small for item " + item.orderItemId());
            }
            if (part.signum() > 0) {
                BigDecimal supplier = f(item.supplier(), end, total).subtract(f(item.supplier(), start, total));
                BigDecimal platformCost = f(item.platformCost(), end, total).subtract(f(item.platformCost(), start, total));
                parts.add(new Part(item.orderItemId(), part.setScale(2), supplier.setScale(2), platformCost.setScale(2)));
            }
            itemStart = itemEnd;
        }
        return parts;
    }

    /** F(x, y) of 12.10: floor to kuruş of x y / T (all non-negative). F(x, T) = x exactly. */
    static BigDecimal f(BigDecimal x, BigDecimal y, BigDecimal total) {
        return x.multiply(y).divide(total, 2, RoundingMode.FLOOR);
    }

    /** The tiling of the former 7.1 (kept for orders with tiny items). */
    private static List<Part> tiledParts(BigDecimal start, BigDecimal end, List<Item> items) {
        List<Part> parts = new ArrayList<>();
        BigDecimal itemStart = BigDecimal.ZERO.setScale(2);
        for (Item item : items) {
            BigDecimal itemEnd = itemStart.add(item.amount());
            BigDecimal a = start.max(itemStart);
            BigDecimal b = end.min(itemEnd);
            if (b.compareTo(a) > 0) {
                BigDecimal supplier = cumulative(item.supplier(), item.amount(), itemStart, itemEnd, b)
                        .subtract(cumulative(item.supplier(), item.amount(), itemStart, itemEnd, a));
                BigDecimal platformCost = cumulative(item.platformCost(), item.amount(), itemStart, itemEnd, b)
                        .subtract(cumulative(item.platformCost(), item.amount(), itemStart, itemEnd, a));
                parts.add(new Part(item.orderItemId(), b.subtract(a).setScale(2), supplier.setScale(2), platformCost.setScale(2)));
            }
            itemStart = itemEnd;
        }
        return parts;
    }

    /** S(x) of the tiling for x in [itemStart, itemEnd]: floor to kuruş of value x (x - itemStart) / itemAmount, exact at the end. */
    static BigDecimal cumulative(BigDecimal value, BigDecimal itemAmount, BigDecimal itemStart, BigDecimal itemEnd, BigDecimal x) {
        if (x.compareTo(itemEnd) >= 0) return value.setScale(2, RoundingMode.UNNECESSARY);
        if (x.compareTo(itemStart) <= 0) return BigDecimal.ZERO.setScale(2);
        return value.multiply(x.subtract(itemStart)).divide(itemAmount, 2, RoundingMode.FLOOR);
    }
}
