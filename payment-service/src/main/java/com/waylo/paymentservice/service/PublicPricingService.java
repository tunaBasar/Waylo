package com.waylo.paymentservice.service;

import com.waylo.paymentservice.domain.PayoutDaySetting;
import com.waylo.paymentservice.domain.Vertical;
import com.waylo.paymentservice.exception.BusinessRuleException;
import com.waylo.paymentservice.repository.PayoutDaySettingRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;

/**
 * DECISIONS-3112-CONTRACT.md 10.2: what /isletme may show. Only the general rate per business type (never a rate agreed with
 * one company) and the admin's "N business days" (empty = no promise).
 */
@Service
public class PublicPricingService {

    public static final String PAYOUT_DAYS_INVALID = "PAYOUT_BUSINESS_DAYS_INVALID";

    public record PublicRate(String vertical, BigDecimal rate) {}
    public record PublicPricing(List<PublicRate> rates, Integer payoutBusinessDays) {}

    private final CommissionService commissionService;
    private final PayoutDaySettingRepository settings;

    public PublicPricingService(CommissionService commissionService, PayoutDaySettingRepository settings) {
        this.commissionService = commissionService;
        this.settings = settings;
    }

    @Transactional(readOnly = true)
    public PublicPricing current() {
        // organization null = the general rate only. A vertical without a rate (and FLIGHT) is left out by effectiveRates.
        List<PublicRate> rates = commissionService
                .effectiveRates(null, Arrays.asList(Vertical.values()), Instant.now()).stream()
                .map(r -> new PublicRate(r.vertical().name(), r.rate()))
                .toList();
        return new PublicPricing(rates, payoutBusinessDays());
    }

    @Transactional(readOnly = true)
    public Integer payoutBusinessDays() {
        return settings.findById(PayoutDaySetting.ROW_ID).map(PayoutDaySetting::getBusinessDays).orElse(null);
    }

    /** null clears the value (no promise on the page), otherwise 1 to 60. */
    @Transactional
    public Integer setPayoutBusinessDays(Integer days, UUID adminId) {
        if (days == null) {
            settings.findById(PayoutDaySetting.ROW_ID).ifPresent(settings::delete);
            return null;
        }
        if (days < PayoutDaySetting.MIN_DAYS || days > PayoutDaySetting.MAX_DAYS) {
            throw new BusinessRuleException(PAYOUT_DAYS_INVALID, "Business days must be between 1 and 60");
        }
        PayoutDaySetting row = settings.findById(PayoutDaySetting.ROW_ID).orElseGet(() -> new PayoutDaySetting(days, adminId));
        row.setBusinessDays(days);
        row.setUpdatedBy(adminId);
        row.setUpdatedAt(Instant.now());
        settings.save(row);
        return days;
    }
}
