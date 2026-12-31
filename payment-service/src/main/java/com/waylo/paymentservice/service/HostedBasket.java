package com.waylo.paymentservice.service;

import com.waylo.paymentservice.exception.BusinessRuleException;
import com.waylo.paymentservice.provider.PaymentProvider;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * IYZICO-CONTRACT.md 3.2 and 4.1: the basket of one hosted payment. Pure, static.
 * <ul>
 *   <li>one line per order item whose part of this payment is above 0; price = charged part + service-fee part</li>
 *   <li>a 0 TL item stays out and gets the item ref ZERO-ITEM-&lt;orderItemId&gt;</li>
 *   <li>subMerchantPrice = min(supplier part, price x (1 - fee reserve rate)), rounded down to the kuruş</li>
 *   <li>lines add up to the payment amount (else IllegalStateException); amount &gt;= 100.000 TL is refused (422)</li>
 * </ul>
 */
public final class HostedBasket {

    public static final BigDecimal PROVIDER_LIMIT = new BigDecimal("100000.00");
    public static final String ZERO_ITEM_PREFIX = "ZERO-ITEM-";

    private HostedBasket() {}

    /** One order item's share of this payment. feePart: its D81 service fee part (flight items), 0 otherwise. */
    /** withholdingTax: e-ticaret stopajı snapshot of the item (IYZICO-CONTRACT.md 9.1, reporting only), null when none. */
    public record Line(UUID orderItemId, String vertical, BigDecimal part, BigDecimal feePart, String subMerchantKey,
                       BigDecimal supplierPart, BigDecimal withholdingTax) {
        public Line(UUID orderItemId, String vertical, BigDecimal part, BigDecimal feePart, String subMerchantKey,
                    BigDecimal supplierPart) {
            this(orderItemId, vertical, part, feePart, subMerchantKey, supplierPart, null);
        }
    }

    /** zeroRefs: orderItemId -> ZERO-ITEM ref of the items left out. */
    public record Basket(List<PaymentProvider.BasketItem> items, Map<UUID, String> zeroRefs) {}

    public static void requireBelowLimit(BigDecimal amount) {
        if (amount.compareTo(PROVIDER_LIMIT) >= 0) {
            throw new BusinessRuleException("AMOUNT_ABOVE_PROVIDER_LIMIT",
                    "Bu tutarda tek ödeme şu an alınamıyor, sepeti bölerek deneyin.");
        }
    }

    public static Basket build(List<Line> lines, BigDecimal amount, BigDecimal feeReserveRate) {
        requireBelowLimit(amount);
        List<PaymentProvider.BasketItem> items = new ArrayList<>();
        Map<UUID, String> zero = new LinkedHashMap<>();
        BigDecimal keep = BigDecimal.ONE.subtract(feeReserveRate);
        BigDecimal sum = BigDecimal.ZERO;
        for (Line l : lines) {
            BigDecimal price = l.part().add(l.feePart() == null ? BigDecimal.ZERO : l.feePart()).setScale(2, RoundingMode.UNNECESSARY);
            if (price.signum() <= 0) {
                zero.put(l.orderItemId(), ZERO_ITEM_PREFIX + l.orderItemId());
                continue;
            }
            BigDecimal cap = price.multiply(keep).setScale(2, RoundingMode.DOWN);
            BigDecimal supplier = l.supplierPart() == null ? BigDecimal.ZERO : l.supplierPart().max(BigDecimal.ZERO);
            items.add(new PaymentProvider.BasketItem(l.orderItemId(), name(l), category(l.vertical()), price, l.subMerchantKey(),
                    supplier.min(cap).setScale(2, RoundingMode.DOWN), l.withholdingTax()));
            sum = sum.add(price);
        }
        if (sum.compareTo(amount) != 0) {
            throw new IllegalStateException("Basket lines add up to " + sum + ", payment amount is " + amount);
        }
        return new Basket(items, zero);
    }

    static String category(String vertical) {
        return switch (vertical == null ? "" : vertical) {
            case "HOTEL" -> "Konaklama";
            case "FLIGHT" -> "Uçak bileti";
            case "BUS" -> "Otobüs bileti";
            case "CAR" -> "Araç kiralama";
            case "TOUR" -> "Paket tur";
            default -> "Seyahat";
        };
    }

    /** The order item has no description in the payment API; category plus a short reference (max 255). */
    static String name(Line l) {
        return category(l.vertical()) + " " + l.orderItemId().toString().substring(0, 8);
    }
}
