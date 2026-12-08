package com.waylo.pricingservice.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** Response for internal pricing quote (§3). taxLines: the taxes inside the net (paid) amount, empty without rates. */
public record QuoteResponse(
        BigDecimal netAmount,
        List<DiscountLine> discountLines,
        BigDecimal taxAmount,
        UUID promoReservationId,
        List<TaxLine> taxLines
) {
    public QuoteResponse(BigDecimal netAmount, List<DiscountLine> discountLines, BigDecimal taxAmount,
                         UUID promoReservationId) {
        this(netAmount, discountLines, taxAmount, promoReservationId, List.of());
    }

    public record DiscountLine(
            String description,
            BigDecimal amount,
            String fundedBy
    ) {}
}
