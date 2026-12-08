package com.waylo.pricingservice.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** Response for internal pricing quote (§3). taxLines: the taxes inside the net (paid) amount, empty without rates.
 *  taxNote: set instead of tax lines for an international flight (D93), null otherwise.
 *  openTicketSourceOrderId / openTicketAmount: the promo code is an "Açık bilet" coupon (BUS-COMPLIANCE 10.2): its source
 *  order and full value, so payment clears that coupon's liability when the new ticket is settled; null otherwise. */
public record QuoteResponse(
        BigDecimal netAmount,
        List<DiscountLine> discountLines,
        BigDecimal taxAmount,
        UUID promoReservationId,
        List<TaxLine> taxLines,
        UUID openTicketSourceOrderId,
        BigDecimal openTicketAmount,
        String taxNote
) {
    public QuoteResponse(BigDecimal netAmount, List<DiscountLine> discountLines, BigDecimal taxAmount,
                         UUID promoReservationId, List<TaxLine> taxLines, UUID openTicketSourceOrderId,
                         BigDecimal openTicketAmount) {
        this(netAmount, discountLines, taxAmount, promoReservationId, taxLines, openTicketSourceOrderId,
                openTicketAmount, null);
    }

    public QuoteResponse(BigDecimal netAmount, List<DiscountLine> discountLines, BigDecimal taxAmount,
                         UUID promoReservationId, List<TaxLine> taxLines) {
        this(netAmount, discountLines, taxAmount, promoReservationId, taxLines, null, null);
    }

    public QuoteResponse(BigDecimal netAmount, List<DiscountLine> discountLines, BigDecimal taxAmount,
                         UUID promoReservationId) {
        this(netAmount, discountLines, taxAmount, promoReservationId, List.of());
    }

    /** Same quote, marked as paid (partly) by the given open-ticket coupon. */
    public QuoteResponse withOpenTicket(com.waylo.pricingservice.domain.PromoCode code) {
        if (code == null || code.getSourceOrderId() == null) return this;
        return new QuoteResponse(netAmount, discountLines, taxAmount, promoReservationId, taxLines, code.getSourceOrderId(),
                code.getCampaign().getDiscountValue(), taxNote);
    }

    /** Same quote with the tax note (D93: international flights carry no KDV lines, only this note). */
    public QuoteResponse withTaxNote(String note) {
        if (note == null) return this;
        return new QuoteResponse(netAmount, discountLines, taxAmount, promoReservationId, taxLines,
                openTicketSourceOrderId, openTicketAmount, note);
    }

    public record DiscountLine(
            String description,
            BigDecimal amount,
            String fundedBy
    ) {}
}
