package com.waylo.pricingservice.dto;

import java.math.BigDecimal;
import java.util.List;

/** Customer-facing preview response — no reservation ID (§5). taxLines: taxes inside the net amount. */
public record PreviewResponse(
        BigDecimal netAmount,
        List<PreviewDiscountLine> discountLines,
        BigDecimal taxAmount,
        List<TaxLine> taxLines
) {
    public PreviewResponse(BigDecimal netAmount, List<PreviewDiscountLine> discountLines, BigDecimal taxAmount) {
        this(netAmount, discountLines, taxAmount, List.of());
    }
}
