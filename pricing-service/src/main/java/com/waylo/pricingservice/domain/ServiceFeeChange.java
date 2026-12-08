package com.waylo.pricingservice.domain;

import jakarta.persistence.*;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

/** Audit row of a service fee change (FLIGHT-AGENT-CONTRACT.md section 1.1). Insert only. */
@Entity
@Table(name = "service_fee_changes")
public class ServiceFeeChange {

    @Id
    private UUID id;
    @Column(nullable = false, length = 20)
    private String vertical;
    @Column(name = "old_amount", precision = 12, scale = 2)
    private BigDecimal oldAmount;
    @Column(name = "new_amount", nullable = false, precision = 12, scale = 2)
    private BigDecimal newAmount;
    @Column(name = "old_enabled")
    private Boolean oldEnabled;
    @Column(name = "new_enabled", nullable = false)
    private boolean newEnabled;
    @Column(name = "changed_by", length = 100)
    private String changedBy;
    @Column(name = "changed_at", nullable = false)
    private Instant changedAt;

    public ServiceFeeChange() { }

    public ServiceFeeChange(String vertical, BigDecimal oldAmount, BigDecimal newAmount, Boolean oldEnabled,
                            boolean newEnabled, String changedBy, Instant changedAt) {
        this.id = UUID.randomUUID();
        this.vertical = vertical;
        this.oldAmount = oldAmount;
        this.newAmount = newAmount;
        this.oldEnabled = oldEnabled;
        this.newEnabled = newEnabled;
        this.changedBy = changedBy;
        this.changedAt = changedAt;
    }

    public UUID getId() { return id; }
    public String getVertical() { return vertical; }
    public BigDecimal getOldAmount() { return oldAmount; }
    public BigDecimal getNewAmount() { return newAmount; }
    public Boolean getOldEnabled() { return oldEnabled; }
    public boolean isNewEnabled() { return newEnabled; }
    public String getChangedBy() { return changedBy; }
    public Instant getChangedAt() { return changedAt; }
}
