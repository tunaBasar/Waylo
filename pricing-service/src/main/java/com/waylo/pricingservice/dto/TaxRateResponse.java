package com.waylo.pricingservice.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.UUID;

/** Response for a tax rate row. inEffect: the start has passed, so the row can no longer be changed or deleted. */
public record TaxRateResponse(
        UUID id,
        String vertical,
        UUID scopeOrgId,
        String taxType,
        BigDecimal rate,
        Boolean inclusive,
        LocalDateTime validFrom,
        String note,
        String createdBy,
        Instant createdAt,
        String updatedBy,
        Instant updatedAt,
        boolean inEffect
) {
    public TaxRateResponse(UUID id, String vertical, UUID scopeOrgId, String taxType, BigDecimal rate, Boolean inclusive,
                           LocalDateTime validFrom) {
        this(id, vertical, scopeOrgId, taxType, rate, inclusive, validFrom, null, null, null, null, null, false);
    }
}
