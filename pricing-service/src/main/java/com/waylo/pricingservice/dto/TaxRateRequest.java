package com.waylo.pricingservice.dto;

import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.UUID;

/** Request to create a tax rate row (TAX-ADMIN-CONTRACT.md 1.1). The rate is a fraction: 0.01 means 1 %. */
public record TaxRateRequest(
        @NotBlank String vertical,
        UUID scopeOrgId,
        @NotBlank String taxType,
        @NotNull @DecimalMin("0.0") @DecimalMax("1.0") BigDecimal rate,
        @NotNull Boolean inclusive,
        @NotNull LocalDateTime validFrom,
        @Size(max = 300) String note
) {
    public TaxRateRequest(String vertical, UUID scopeOrgId, String taxType, BigDecimal rate, Boolean inclusive,
                          LocalDateTime validFrom) {
        this(vertical, scopeOrgId, taxType, rate, inclusive, validFrom, null);
    }
}
