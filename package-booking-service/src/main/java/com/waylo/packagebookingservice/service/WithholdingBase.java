package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.domain.OrderItemVertical;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.math.BigDecimal;
import java.math.RoundingMode;

/**
 * E-ticaret stopajı base of one order item (IYZICO-CONTRACT.md 9.1, D99): the seller's sale price after the
 * partner-funded discount, without KDV and konaklama vergisi. The taxes are split out exactly like pricing-service
 * splits the item's tax lines (TAX-ADMIN 1.4): B = price / (1 + sum of the item's rates), each tax = B x rate rounded
 * HALF_UP to kuruş, base = price - taxes. The rates are the item's own tax lines, so dated rates (konaklama vergisi
 * 2 % / 1 %, KDV) are the ones pricing chose. FLIGHT and items without a price give null (not withheld).
 */
public final class WithholdingBase {

    private static final JsonMapper MAPPER = JsonMapper.builder().build();

    private WithholdingBase() {}

    public static BigDecimal of(OrderItemVertical vertical, BigDecimal gross, BigDecimal discount, String fundedBy,
                                String taxLinesJson) {
        if (vertical == null || vertical == OrderItemVertical.FLIGHT || gross == null) return null;
        BigDecimal price = gross;
        if ("PARTNER".equals(fundedBy) && discount != null) price = price.subtract(discount);
        if (price.signum() <= 0) return BigDecimal.ZERO.setScale(2);
        BigDecimal rateSum = BigDecimal.ZERO;
        java.util.List<BigDecimal> rates = new java.util.ArrayList<>();
        JsonNode lines = read(taxLinesJson);
        if (lines != null && lines.isArray()) {
            for (JsonNode t : lines) {
                if (!t.hasNonNull("rate")) continue;
                BigDecimal r = t.get("rate").decimalValue();
                rates.add(r);
                rateSum = rateSum.add(r);
            }
        }
        if (rates.isEmpty()) return price.setScale(2, RoundingMode.HALF_UP);
        BigDecimal b = price.divide(BigDecimal.ONE.add(rateSum), 10, RoundingMode.HALF_UP);
        BigDecimal taxes = BigDecimal.ZERO;
        for (BigDecimal r : rates) taxes = taxes.add(b.multiply(r).setScale(2, RoundingMode.HALF_UP));
        return price.subtract(taxes).setScale(2, RoundingMode.HALF_UP);
    }

    private static JsonNode read(String json) {
        if (json == null || json.isBlank()) return null;
        try {
            return MAPPER.readTree(json);
        } catch (RuntimeException e) {
            return null;
        }
    }
}
