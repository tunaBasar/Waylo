package com.waylo.pricingservice.service;

import com.waylo.pricingservice.domain.Campaign;
import com.waylo.pricingservice.domain.DiscountType;
import com.waylo.pricingservice.domain.FundedBy;
import com.waylo.pricingservice.domain.PromoCode;
import com.waylo.pricingservice.exception.BusinessRuleException;
import com.waylo.pricingservice.repository.CampaignRepository;
import com.waylo.pricingservice.repository.PromoCodeRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.List;
import java.util.UUID;

/**
 * "Açık bilet" (BUS-COMPLIANCE-CONTRACT.md section 5.2): a bus cancellation after the 12 h deadline turns the paid amount
 * into a personal, single-use, fixed-amount coupon for every bus company (vertical OTOBÜS, no partner scope), valid
 * 6 months, platform funded, one per cancelled purchase. Built on the promo model so checkout redeems it as a promo code.
 */
@Service
public class OpenTicketService {

    public static final String VERTICAL = "OTOBÜS";
    public static final int VALID_MONTHS = 6;
    private static final ZoneId ISTANBUL = ZoneId.of("Europe/Istanbul");
    private static final String ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

    public record OpenTicket(String code, BigDecimal amount, String currency, LocalDateTime validUntil, boolean used,
                             UUID sourceOrderId) {
        static OpenTicket of(PromoCode p) {
            return new OpenTicket(p.getCode(), p.getCampaign().getDiscountValue().setScale(2, RoundingMode.HALF_EVEN), "TRY",
                    p.getValidUntil(), p.getUsesCount() != null && p.getUsesCount() > 0, p.getSourceOrderId());
        }
    }

    private final PromoCodeRepository codes;
    private final CampaignRepository campaigns;
    private final Clock clock;
    private final SecureRandom random = new SecureRandom();

    public OpenTicketService(PromoCodeRepository codes, CampaignRepository campaigns, Clock clock) {
        this.codes = codes;
        this.campaigns = campaigns;
        this.clock = clock;
    }

    /** Idempotent per source order: a repeated call returns the coupon issued the first time. */
    @Transactional
    public OpenTicket issue(UUID sourceOrderId, String customerId, BigDecimal amount, String currency) {
        if (sourceOrderId == null || customerId == null || customerId.isBlank()) {
            throw new BusinessRuleException("INVALID_OPEN_TICKET", "sourceOrderId and customerId are required");
        }
        if (amount == null || amount.signum() <= 0) {
            throw new BusinessRuleException("INVALID_OPEN_TICKET", "amount must be positive");
        }
        if (currency != null && !"TRY".equals(currency)) {
            throw new BusinessRuleException("INVALID_OPEN_TICKET", "Only TRY open tickets are supported");
        }
        var existing = codes.findBySourceOrderId(sourceOrderId);
        if (existing.isPresent()) return OpenTicket.of(existing.get());

        LocalDateTime now = LocalDateTime.now(clock.withZone(ISTANBUL));
        LocalDateTime until = now.plusMonths(VALID_MONTHS);
        Campaign c = new Campaign();
        c.setId(UUID.randomUUID());
        c.setName("Açık bilet");
        c.setVertical(VERTICAL);
        c.setScopeOrgId(null);
        c.setDiscountType(DiscountType.FIXED);
        c.setDiscountValue(amount.setScale(2, RoundingMode.HALF_EVEN));
        c.setMinOrderAmount(BigDecimal.ZERO);
        c.setStartAt(now);
        c.setEndAt(until);
        c.setMaxUsesGlobal(1);
        c.setMaxUsesPerUser(1);
        c.setFundedBy(FundedBy.PLATFORM);
        c.setDescription("Açık bilet, iptal edilen sipariş " + sourceOrderId);
        campaigns.save(c);

        PromoCode p = new PromoCode();
        p.setId(UUID.randomUUID());
        p.setCampaign(c);
        p.setCode(newCode());
        p.setMaxUsesTotal(1);
        p.setUsesCount(0);
        p.setValidFrom(now);
        p.setValidUntil(until);
        p.setCustomerId(customerId);
        p.setSourceOrderId(sourceOrderId);
        return OpenTicket.of(codes.saveAndFlush(p));
    }

    /**
     * BUS-COMPLIANCE 10.2: coupons past their validity that were never used (Istanbul time); payment-service moves what it
     * still owes for them to income. Safe to ask repeatedly: payment books each source order once.
     */
    @Transactional(readOnly = true)
    public List<OpenTicket> expiredUnused() {
        LocalDateTime now = LocalDateTime.now(clock.withZone(ISTANBUL));
        return codes.findBySourceOrderIdIsNotNullAndValidUntilBefore(now).stream()
                .map(OpenTicket::of).filter(t -> !t.used()).toList();
    }

    @Transactional(readOnly = true)
    public List<OpenTicket> mine(String customerId) {
        return codes.findByCustomerIdAndSourceOrderIdIsNotNullOrderByValidUntilDesc(customerId).stream()
                .map(OpenTicket::of).toList();
    }

    String newCode() {
        StringBuilder sb = new StringBuilder("ACIK-");
        for (int i = 0; i < 10; i++) sb.append(ALPHABET.charAt(random.nextInt(ALPHABET.length())));
        return sb.toString();
    }
}
