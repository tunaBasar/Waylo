package com.waylo.pricingservice.dto;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.LocalDateTime;

/** PATCH of a tax rate row that has not started yet. Absent fields stay as they are. */
public record TaxRateUpdateRequest(
        @DecimalMin("0.0") @DecimalMax("1.0") BigDecimal rate,
        LocalDateTime validFrom,
        @Size(max = 300) String note
) {}
