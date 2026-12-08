package com.waylo.pricingservice.dto;

import java.math.BigDecimal;
import java.util.List;

/** Customer-facing preview response — no reservation ID (§5). taxLines: taxes inside the net amount; taxNote set instead
 *  of lines for an international flight (D93). */
public record PreviewResponse(
        BigDecimal netAmount,
        List<PreviewDiscountLine> discountLines,
        BigDecimal taxAmount,
        List<TaxLine> taxLines,
        String taxNote
) {
    public PreviewResponse(BigDecimal netAmount, List<PreviewDiscountLine> discountLines, BigDecimal taxAmount,
                           List<TaxLine> taxLines) {
        this(netAmount, discountLines, taxAmount, taxLines, null);
    }

    public PreviewResponse(BigDecimal netAmount, List<PreviewDiscountLine> discountLines, BigDecimal taxAmount) {
        this(netAmount, discountLines, taxAmount, List.of());
    }
}
