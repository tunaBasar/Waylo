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
        LocalDate serviceDate,
        Boolean international
) {
    public PreviewRequest(String vertical, UUID supplierOrganizationId, BigDecimal grossAmount, String currency,
                          String promoCode, LocalDate serviceDate) {
        this(vertical, supplierOrganizationId, grossAmount, currency, promoCode, serviceDate, null);
    }

    public PreviewRequest(String vertical, UUID supplierOrganizationId, BigDecimal grossAmount, String currency,
                          String promoCode) {
        this(vertical, supplierOrganizationId, grossAmount, currency, promoCode, null);
    }

    /** International flight (D93): no FLIGHT KDV. Absent = false. */
    public boolean isInternational() { return Boolean.TRUE.equals(international); }
}
