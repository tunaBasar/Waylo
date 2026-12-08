package com.waylo.packagebookingservice.service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.List;

/**
 * LOYALTY-CONTRACT.md 3.3: spent points become a PLATFORM-funded discount "Puan indirimi" spread over the order items in
 * proportion to their amounts, so a later partial refund knows each item's points. Items whose price already carries a
 * PARTNER-funded discount do not take a share (one funding party per item, PAYOUT-CONTRACT 10.3). The 50 % cap is checked
 * by crm against {@link #eligibleTotal}, so every item keeps at least half of its price. Pure, unit tested.
 */
public final class LoyaltySplit {

    private LoyaltySplit() { }

    public static final int POINTS_PER_TL_OFF = 100;

    /** Per item: points and the TL discount they buy (0 for items that take no share). */
    public record Share(int points, BigDecimal discount) { }

    public static boolean eligible(PricingApplier.Priced p) {
        return p.net() != null && p.net().signum() > 0 && (p.fundedBy() == null || "PLATFORM".equals(p.fundedBy())
                || p.discount() == null || p.discount().signum() == 0);
    }

    public static BigDecimal eligibleTotal(List<PricingApplier.Priced> priced) {
        return priced.stream().filter(LoyaltySplit::eligible).map(PricingApplier.Priced::net).reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    /** Points spread by item net (floor), the remainder to the largest eligible item; each item's TL = its points / 100. */
    public static List<Share> split(List<PricingApplier.Priced> priced, int points) {
        List<Share> out = new ArrayList<>();
        BigDecimal total = eligibleTotal(priced);
        if (points <= 0 || total.signum() <= 0) {
            priced.forEach(p -> out.add(new Share(0, BigDecimal.ZERO.setScale(2))));
            return out;
        }
        int[] pts = new int[priced.size()];
        int given = 0, largest = -1;
        for (int i = 0; i < priced.size(); i++) {
            PricingApplier.Priced p = priced.get(i);
            if (!eligible(p)) continue;
            pts[i] = BigDecimal.valueOf(points).multiply(p.net()).divide(total, 0, RoundingMode.FLOOR).intValue();
            given += pts[i];
            if (largest < 0 || p.net().compareTo(priced.get(largest).net()) > 0) largest = i;
        }
        pts[largest] += points - given;
        for (int pt : pts) {
            out.add(new Share(pt, BigDecimal.valueOf(pt).divide(BigDecimal.valueOf(POINTS_PER_TL_OFF), 2, RoundingMode.FLOOR)));
        }
        return out;
    }

    /** The item price after its share: discount grows by the share, funded by PLATFORM, net shrinks by it. */
    public static PricingApplier.Priced apply(PricingApplier.Priced p, Share s) {
        if (s.discount().signum() <= 0) return p;
        BigDecimal discount = (p.discount() == null ? BigDecimal.ZERO : p.discount()).add(s.discount());
        return new PricingApplier.Priced(p.gross(), discount, "PLATFORM", p.net().subtract(s.discount()), p.tax(), p.promoCode(),
                p.taxLinesJson(), p.openTicketSourceOrderId(), p.openTicketAmount());
    }
}
