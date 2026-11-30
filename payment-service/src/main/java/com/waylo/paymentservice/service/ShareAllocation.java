package com.waylo.paymentservice.service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;

/**
 * Split bill: the one exact allocation of a share over the order items (SPLIT-BILL-CONTRACT.md 7.1). Pure, no state.
 * <ul>
 *   <li>Items in canonical order (ascending orderItemId string); item j covers [I_(j-1), I_j) of the order total.</li>
 *   <li>The share covers [offset, offset + amount); its part of item j is the exact length of the intersection.</li>
 *   <li>Supplier part of [a, b) inside item j = S(b) - S(a), S(x) = floor_to_kurus(supplier x (x - I_(j-1)) / amount_j),
 *       S(I_j) = supplier exactly. The platform cost (platform-funded discount) is split by the same rule.</li>
 *   <li>Commission part = part + platform cost part - supplier part.</li>
 * </ul>
 * Because S is cumulative, the parts of every item over all shares add up exactly to the item's values, whatever the shares.
 */
final class ShareAllocation {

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
        List<Part> parts = new ArrayList<>();
        BigDecimal itemStart = BigDecimal.ZERO.setScale(2);
        for (Item item : canonical(items)) {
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

    /** S(x) of 7.1 for x in [itemStart, itemEnd]: floor to kuruş of value x (x - itemStart) / itemAmount, exact at the end. */
    static BigDecimal cumulative(BigDecimal value, BigDecimal itemAmount, BigDecimal itemStart, BigDecimal itemEnd, BigDecimal x) {
        if (x.compareTo(itemEnd) >= 0) return value.setScale(2, RoundingMode.UNNECESSARY);
        if (x.compareTo(itemStart) <= 0) return BigDecimal.ZERO.setScale(2);
        return value.multiply(x.subtract(itemStart)).divide(itemAmount, 2, RoundingMode.FLOOR);
    }
}
