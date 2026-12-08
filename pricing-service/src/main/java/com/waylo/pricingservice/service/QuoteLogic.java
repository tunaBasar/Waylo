package com.waylo.pricingservice.service;

import com.waylo.pricingservice.domain.Campaign;
import com.waylo.pricingservice.domain.DiscountType;
import com.waylo.pricingservice.domain.FundedBy;
import com.waylo.pricingservice.dto.PreviewResponse;
import com.waylo.pricingservice.dto.PreviewDiscountLine;
import com.waylo.pricingservice.dto.QuoteRequest;
import com.waylo.pricingservice.dto.QuoteResponse;
import com.waylo.pricingservice.exception.BusinessRuleException;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Optional;

/**
 * Pure quote computation logic. No database access.
 * All monetary fields use HALF_EVEN rounding.
 * Times use Europe/Istanbul timezone (§1).
 */
public class QuoteLogic {

    private static final ZoneId ISTANBUL = ZoneId.of("Europe/Istanbul");

    private final Optional<BigDecimal> commissionRate;

    public QuoteLogic(Optional<BigDecimal> commissionRate) {
        this.commissionRate = commissionRate;
    }

    /**
     * Compute a quote (with reservation possible).
     */
    public QuoteResponse computeQuote(QuoteRequest request, Campaign campaign) {
        if (request.promoCode() == null || request.promoCode().isEmpty()) {
            return zeroDiscountQuote(request);
        }
        return quotedWithPromo(request, campaign);
    }

    /**
     * Compute a preview (no reservation).
     */
    public PreviewResponse computePreview(QuoteRequest request, Campaign campaign) {
        if (request.promoCode() == null || request.promoCode().isEmpty()) {
            return zeroDiscountPreview(request);
        }
        return previewWithPromo(request, campaign);
    }

    // -- no promo code --

    private QuoteResponse zeroDiscountQuote(QuoteRequest request) {
        return new QuoteResponse(
                request.grossAmount(),
                Collections.emptyList(),
                null,
                null);
    }

    private PreviewResponse zeroDiscountPreview(QuoteRequest request) {
        return new PreviewResponse(
                request.grossAmount(),
                Collections.emptyList(),
                null);
    }

    // -- with promo code --

    private QuoteResponse quotedWithPromo(QuoteRequest request, Campaign campaign) {
        BigDecimal gross = request.grossAmount();
        // BUS-COMPLIANCE 10.2: a discount worth more than the price (an open-ticket coupon) is capped at the price, so a
        // full cover still yields one line and net = gross - sum(lines) = 0 for the caller.
        BigDecimal applied = computeDiscount(campaign, gross).min(gross).max(BigDecimal.ZERO);
        if (applied.signum() <= 0) {
            return new QuoteResponse(gross, Collections.emptyList(), null, null);
        }
        BigDecimal net = gross.subtract(applied);
        checkPartnerShare(campaign, gross, net);
        List<QuoteResponse.DiscountLine> lines = new ArrayList<>();
        lines.add(new QuoteResponse.DiscountLine(buildDiscountDescription(campaign, applied), applied, campaign.getFundedBy().name()));
        return new QuoteResponse(net, lines, null, null);
    }

    private PreviewResponse previewWithPromo(QuoteRequest request, Campaign campaign) {
        BigDecimal gross = request.grossAmount();
        BigDecimal applied = computeDiscount(campaign, gross).min(gross).max(BigDecimal.ZERO);
        if (applied.signum() <= 0) {
            return new PreviewResponse(gross, Collections.emptyList(), null);
        }
        BigDecimal net = gross.subtract(applied);
        checkPartnerShare(campaign, gross, net);
        List<PreviewDiscountLine> lines = new ArrayList<>();
        lines.add(new PreviewDiscountLine(buildDiscountDescription(campaign, applied), applied, campaign.getFundedBy().name()));
        return new PreviewResponse(net, lines, null);
    }

    /** A PARTNER-funded discount may not exceed the partner's payout share (net - gross x commission), full cover included. */
    private void checkPartnerShare(Campaign campaign, BigDecimal gross, BigDecimal net) {
        if (!FundedBy.PARTNER.equals(campaign.getFundedBy()) || commissionRate.isEmpty()) return;
        BigDecimal commission = gross.multiply(commissionRate.get()).setScale(2, RoundingMode.HALF_EVEN);
        if (net.subtract(commission).compareTo(BigDecimal.ZERO) < 0) {
            throw new BusinessRuleException("DISCOUNT_EXCEEDS_PARTNER_SHARE",
                    "Discount exceeds partner payout share. net=" + net + " gross*rate=" + commission);
        }
    }

    // -- helpers --

    private BigDecimal computeDiscount(Campaign campaign, BigDecimal gross) {
        BigDecimal value = campaign.getDiscountValue();
        BigDecimal discount;

        switch (campaign.getDiscountType()) {
            case PERCENTAGE -> discount = gross.multiply(value)
                    .divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_EVEN);
            case FIXED -> discount = value;
            default -> throw new IllegalArgumentException(
                    "Unknown discount type: " + campaign.getDiscountType());
        }

        return discount.max(BigDecimal.ZERO);
    }

    private String buildDiscountDescription(Campaign campaign, BigDecimal amount) {
        if (DiscountType.PERCENTAGE.equals(campaign.getDiscountType())) {
            return campaign.getName() + " (" + campaign.getDiscountValue().toPlainString() + "%)";
        }
        return campaign.getName() + " (" + amount + ")";
    }
}
