package com.waylo.pricingservice.service;

import com.waylo.pricingservice.domain.Campaign;
import com.waylo.pricingservice.dto.PreviewRequest;
import com.waylo.pricingservice.dto.PreviewResponse;
import com.waylo.pricingservice.dto.QuoteRequest;
import com.waylo.pricingservice.dto.TaxLine;
import com.waylo.pricingservice.repository.CampaignRepository;

import java.time.Clock;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.Collections;
import java.util.List;

/**
 * Customer-facing preview service (§5).
 * Reads from Campaign to compute preview with a promo code.
 */
public class PreviewService {

    /** Campaign times are Istanbul local time, so "now" must be too (the container runs in UTC). */
    static final ZoneId ISTANBUL = ZoneId.of("Europe/Istanbul");

    private final QuoteLogic quoteLogic;
    private final CampaignRepository campaignRepo;
    private final TaxService taxService;
    private final Clock clock;

    public PreviewService(QuoteLogic quoteLogic, CampaignRepository campaignRepo, TaxService taxService, Clock clock) {
        this.quoteLogic = quoteLogic;
        this.campaignRepo = campaignRepo;
        this.taxService = taxService;
        this.clock = clock;
    }

    /** Preview with the taxes inside the net amount (TAX-ADMIN-CONTRACT.md 1.5). */
    public PreviewResponse preview(PreviewRequest request, String promoCode) {
        PreviewResponse p = discountPreview(request, promoCode);
        List<TaxLine> lines = taxService.linesFor(request.vertical(), request.supplierOrganizationId(),
                request.serviceDate(), p.netAmount(), request.isInternational());
        return new PreviewResponse(p.netAmount(), p.discountLines(), TaxCalculator.total(lines), lines,
                TaxService.taxNote(request.vertical(), request.isInternational()));
    }

    /**
     * Find an active campaign and compute a preview.
     * Does not create reservations.
     */
    private PreviewResponse discountPreview(PreviewRequest request, String promoCode) {
        LocalDateTime now = LocalDateTime.now(clock.withZone(ISTANBUL));
        List<Campaign> candidates = campaignRepo.findActiveForVerticalAndOrg(
                request.vertical(),
                request.supplierOrganizationId(),
                now);

        if (candidates.isEmpty()) {
            // Try platform-level campaigns (no scopeOrgId)
            candidates = campaignRepo.findActivePlatformForVertical(
                    request.vertical(), now);
        }

        if (candidates.isEmpty()) {
            // No campaign found: return zero discount preview (200)
            return new PreviewResponse(
                    request.grossAmount(),
                    Collections.emptyList(),
                    null);
        }

        Campaign campaign = candidates.get(0);

        // Build a request object for quote logic
        QuoteRequest quoteReq = new QuoteRequest(
                request.vertical(),
                request.supplierOrganizationId(),
                request.grossAmount(),
                request.currency(),
                "guest",
                promoCode,
                null,
                null);

        return quoteLogic.computePreview(quoteReq, campaign);
    }
}
