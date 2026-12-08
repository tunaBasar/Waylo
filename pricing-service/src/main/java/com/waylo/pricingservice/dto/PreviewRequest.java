package com.waylo.pricingservice.dto;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

/** Customer-facing preview request (§5). serviceDate selects the tax rate (optional). */
public record PreviewRequest(
        String vertical,
        UUID supplierOrganizationId,
        BigDecimal grossAmount,
        String currency,
        String promoCode,
        LocalDate serviceDate
) {
    public PreviewRequest(String vertical, UUID supplierOrganizationId, BigDecimal grossAmount, String currency,
                          String promoCode) {
        this(vertical, supplierOrganizationId, grossAmount, currency, promoCode, null);
    }
}
