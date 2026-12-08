package com.waylo.pricingservice.service;

import com.waylo.pricingservice.domain.ServiceFee;
import com.waylo.pricingservice.domain.ServiceFeeChange;
import com.waylo.pricingservice.exception.BusinessRuleException;
import com.waylo.pricingservice.repository.ServiceFeeChangeRepository;
import com.waylo.pricingservice.repository.ServiceFeeRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.Instant;
import java.util.List;

/**
 * FLIGHT-AGENT-CONTRACT.md section 1.1: the platform service fee per passenger per flight leg. Admin changes are audited
 * and only affect new orders (an order keeps the fee it was created with).
 */
@Service
public class ServiceFeeService {

    public static final String FLIGHT = "FLIGHT";
    static final BigDecimal MAX = new BigDecimal("10000.00");

    /** What a new flight order charges per passenger and leg; amount 0 when switched off. */
    public record Fee(String vertical, BigDecimal amount, String currency, boolean enabled, String updatedBy, Instant updatedAt) {
        public BigDecimal effective() { return enabled ? amount : BigDecimal.ZERO.setScale(2); }
    }

    public record Change(BigDecimal oldAmount, BigDecimal newAmount, Boolean oldEnabled, boolean newEnabled,
                         String changedBy, Instant changedAt) { }

    private final ServiceFeeRepository fees;
    private final ServiceFeeChangeRepository changes;
    private final Clock clock;

    public ServiceFeeService(ServiceFeeRepository fees, ServiceFeeChangeRepository changes, Clock clock) {
        this.fees = fees;
        this.changes = changes;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public Fee get(String vertical) {
        requireFlight(vertical);
        return fees.findById(FLIGHT).map(ServiceFeeService::of)
                .orElse(new Fee(FLIGHT, BigDecimal.ZERO.setScale(2), "TRY", false, null, null));
    }

    @Transactional
    public Fee update(String vertical, BigDecimal amount, boolean enabled, String adminId) {
        requireFlight(vertical);
        if (amount == null || amount.signum() < 0 || amount.compareTo(MAX) > 0 || amount.scale() > 2) {
            throw new BusinessRuleException("INVALID_SERVICE_FEE", "Fee must be between 0 and " + MAX + " with at most 2 decimals");
        }
        ServiceFee f = fees.findById(FLIGHT).orElseGet(() -> {
            ServiceFee n = new ServiceFee();
            n.setVertical(FLIGHT);
            return n;
        });
        BigDecimal old = f.getAmount();
        Boolean oldEnabled = f.getAmount() == null ? null : f.isEnabled();
        Instant now = clock.instant();
        f.setAmount(amount.setScale(2, RoundingMode.HALF_EVEN));
        f.setEnabled(enabled);
        f.setUpdatedBy(adminId);
        f.setUpdatedAt(now);
        fees.save(f);
        changes.save(new ServiceFeeChange(FLIGHT, old, f.getAmount(), oldEnabled, enabled, adminId, now));
        return of(f);
    }

    @Transactional(readOnly = true)
    public List<Change> history(String vertical) {
        requireFlight(vertical);
        return changes.findTop50ByVerticalOrderByChangedAtDesc(FLIGHT).stream()
                .map(c -> new Change(c.getOldAmount(), c.getNewAmount(), c.getOldEnabled(), c.isNewEnabled(), c.getChangedBy(),
                        c.getChangedAt())).toList();
    }

    private static Fee of(ServiceFee f) {
        return new Fee(f.getVertical(), f.getAmount(), f.getCurrency(), f.isEnabled(), f.getUpdatedBy(), f.getUpdatedAt());
    }

    private static void requireFlight(String vertical) {
        if (!FLIGHT.equals(vertical)) {
            throw new BusinessRuleException("UNSUPPORTED_SERVICE_FEE", "A service fee exists only for FLIGHT");
        }
    }
}
