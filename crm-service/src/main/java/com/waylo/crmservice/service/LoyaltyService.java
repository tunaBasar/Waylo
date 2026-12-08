package com.waylo.crmservice.service;

import com.waylo.crmservice.domain.Customer;
import com.waylo.crmservice.domain.CustomerTier;
import com.waylo.crmservice.repository.CustomerRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.UUID;

/**
 * Loyalty earning (LOYALTY-CONTRACT.md section 2). points-per-try = points per 1 TRY actually paid for a redeemed order
 * item (after discounts and after points spent on it; 0 = earning off). The ledger (LoyaltyLedger) books it once per item.
 * Tier thresholds (0 = that tier disabled) only ever raise a tier; tiers stay off until a later decision.
 */
@Service
public class LoyaltyService {

    private final CustomerRepository customers;
    private final LoyaltyLedger ledger;
    private final BigDecimal pointsPerTry;
    private final int silver;
    private final int gold;
    private final int platinum;

    public LoyaltyService(CustomerRepository customers, LoyaltyLedger ledger,
                          @Value("${waylo.crm.loyalty.points-per-try:0}") BigDecimal pointsPerTry,
                          @Value("${waylo.crm.loyalty.tier-silver-points:0}") int silver,
                          @Value("${waylo.crm.loyalty.tier-gold-points:0}") int gold,
                          @Value("${waylo.crm.loyalty.tier-platinum-points:0}") int platinum) {
        this.customers = customers;
        this.ledger = ledger;
        this.pointsPerTry = pointsPerTry;
        this.silver = silver;
        this.gold = gold;
        this.platinum = platinum;
    }

    public boolean isEnabled() {
        return pointsPerTry != null && pointsPerTry.signum() > 0;
    }

    /** Points for an amount actually paid (floor). */
    public int pointsFor(BigDecimal paidTry) {
        if (!isEnabled() || paidTry == null || paidTry.signum() <= 0) return 0;
        return paidTry.multiply(pointsPerTry).setScale(0, RoundingMode.FLOOR).intValue();
    }

    /** Awards points once per order item. Returns points awarded (0 if disabled, duplicate, non-TRY or unknown customer). */
    @Transactional
    public int awardForRedeemedItem(UUID orderId, UUID orderItemId, UUID customerId, String currency, BigDecimal amountPaid) {
        if (!isEnabled() || orderItemId == null || customerId == null || !"TRY".equalsIgnoreCase(currency)) return 0;
        int points = pointsFor(amountPaid);
        if (points <= 0) return 0;
        int awarded = ledger.earn(customerId, orderId, orderItemId, points).map(LoyaltyLedger.Entry::points).orElse(0);
        if (awarded > 0) {
            Customer c = customers.findById(customerId).orElse(null);
            if (c != null) {
                CustomerTier target = tierFor(c.getLoyaltyPoints());
                if (target.ordinal() > c.getTier().ordinal()) {
                    c.setTier(target);
                    customers.save(c);
                }
            }
        }
        return awarded;
    }

    /** Back-compat for callers without the order id. */
    @Transactional
    public int awardForRedeemedItem(UUID orderItemId, UUID customerId, String currency, BigDecimal amountPaid) {
        return awardForRedeemedItem(null, orderItemId, customerId, currency, amountPaid);
    }

    CustomerTier tierFor(int points) {
        if (platinum > 0 && points >= platinum) return CustomerTier.PLATINUM;
        if (gold > 0 && points >= gold) return CustomerTier.GOLD;
        if (silver > 0 && points >= silver) return CustomerTier.SILVER;
        return CustomerTier.BRONZE;
    }
}
