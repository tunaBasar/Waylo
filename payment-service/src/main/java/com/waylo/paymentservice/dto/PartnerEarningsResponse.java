package com.waylo.paymentservice.dto;

import com.waylo.paymentservice.domain.EscrowStatus;
import com.waylo.paymentservice.domain.Vertical;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Partner-facing earnings. partnerNet is the supplier share. Totals are partner net per escrow state, one row per currency in
 * totalsByCurrency. currency and totals are kept for backward compatibility and only filled when exactly one currency exists.
 */
public record PartnerEarningsResponse(String currency, Totals totals, List<CurrencyTotals> totalsByCurrency, List<Row> items) {

    /** totalWithholdingTax: e-ticaret stopajı of the non-refunded items of this currency (IYZICO-CONTRACT.md 9.1). */
    public record CurrencyTotals(String currency, BigDecimal held, BigDecimal released, BigDecimal refunded,
                                 BigDecimal totalWithholdingTax) {}


    /**
     * providerSettledAmount: paid by iyzico to the partner on approval; wayloPayableAmount: paid from Waylo's payout wallet
     * ("Waylo tarafından ödenecek", IYZICO-CONTRACT.md 4.1-4.2). They add up to partnerNet; TEST: provider part 0.
     * withholdingTaxAmount: e-ticaret stopajı ("Stopaj (%1)", IYZICO-CONTRACT.md 9.1), already deducted from partnerNet.
     * wayloPayableAmount is 0 for a REFUNDED or open-ticket item (never paid out). commissionRate: snapshot at capture.
     * orderId (D137, s6): the partner finds the booking of the row on its orders page.
     * hotelId, hotelName (D150): the hotel of the item from package-booking, null when not a hotel item or not known.
     */
    public record Row(UUID orderItemId, Vertical vertical, BigDecimal gross, BigDecimal commission,
                      BigDecimal partnerNet, EscrowStatus escrowState, Instant heldAt, Instant releasedAt,
                      BigDecimal providerSettledAmount, BigDecimal wayloPayableAmount, BigDecimal withholdingTaxAmount,
                      BigDecimal commissionRate, UUID orderId, UUID hotelId, String hotelName) {}

    public record Totals(BigDecimal held, BigDecimal released, BigDecimal refunded) {}
}
