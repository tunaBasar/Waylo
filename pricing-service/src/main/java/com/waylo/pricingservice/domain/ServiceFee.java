package com.waylo.pricingservice.domain;

import jakarta.persistence.*;

import java.math.BigDecimal;
import java.time.Instant;

/** Platform service fee (FLIGHT-AGENT-CONTRACT.md section 1.1): per passenger per flight leg, admin managed. */
@Entity
@Table(name = "service_fees")
public class ServiceFee {

    @Id
    @Column(length = 20)
    private String vertical;

    @Column(nullable = false, precision = 12, scale = 2)
    private BigDecimal amount;

    @Column(nullable = false, length = 3)
    private String currency = "TRY";

    @Column(nullable = false)
    private boolean enabled;

    @Column(name = "updated_by", length = 100)
    private String updatedBy;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    public String getVertical() { return vertical; }
    public void setVertical(String vertical) { this.vertical = vertical; }
    public BigDecimal getAmount() { return amount; }
    public void setAmount(BigDecimal amount) { this.amount = amount; }
    public String getCurrency() { return currency; }
    public void setCurrency(String currency) { this.currency = currency; }
    public boolean isEnabled() { return enabled; }
    public void setEnabled(boolean enabled) { this.enabled = enabled; }
    public String getUpdatedBy() { return updatedBy; }
    public void setUpdatedBy(String updatedBy) { this.updatedBy = updatedBy; }
    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}
