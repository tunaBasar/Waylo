package com.waylo.pricingservice.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

/**
 * Request for internal pricing quote (§3). serviceDate (hotel check-in, flight/bus departure, car pickup, Istanbul
 * date) selects the tax rate; without it the sale date is used (TAX-ADMIN-CONTRACT.md 1.3).
 */
public record QuoteRequest(
        @NotBlank String vertical,
        @NotNull UUID supplierOrganizationId,
        @NotNull @DecimalMin("0") BigDecimal grossAmount,
        @NotBlank String currency,
        @NotBlank String customerId,
        String promoCode,
        UUID orderId,
        BigDecimal commissionRate,
        LocalDate serviceDate,
        Boolean international
) {
    public QuoteRequest(String vertical, UUID supplierOrganizationId, BigDecimal grossAmount, String currency,
                        String customerId, String promoCode, UUID orderId, BigDecimal commissionRate,
                        LocalDate serviceDate) {
        this(vertical, supplierOrganizationId, grossAmount, currency, customerId, promoCode, orderId, commissionRate,
                serviceDate, null);
    }

    public QuoteRequest(String vertical, UUID supplierOrganizationId, BigDecimal grossAmount, String currency,
                        String customerId, String promoCode, UUID orderId, BigDecimal commissionRate) {
        this(vertical, supplierOrganizationId, grossAmount, currency, customerId, promoCode, orderId, commissionRate, null);
    }

    /** International flight (D93): no FLIGHT KDV. Absent = false. */
    public boolean isInternational() { return Boolean.TRUE.equals(international); }
}
