package com.waylo.pricingservice.domain;

import jakarta.persistence.*;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.UUID;

/**
 * Dated tax rate row (TAX-ADMIN-CONTRACT.md). A row in effect is never edited; a change is a new dated row.
 * Maps to tax_rates table.
 */
@Entity
@Table(name = "tax_rates")
public class TaxRate {

    @Id
    private UUID id;

    @Column(nullable = false)
    private String vertical;

    @Column(name = "scope_org_id")
    private UUID scopeOrgId;

    @Column(name = "tax_type", nullable = false)
    private String taxType;

    @Column(nullable = false, precision = 5, scale = 4)
    private BigDecimal rate;

    @Column(nullable = false)
    private Boolean inclusive;

    @Column(name = "valid_from", nullable = false)
    private LocalDateTime validFrom;

    @Column(length = 300)
    private String note;

    @Column(name = "created_by", length = 100)
    private String createdBy;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    @Column(name = "updated_by", length = 100)
    private String updatedBy;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }

    public String getVertical() { return vertical; }
    public void setVertical(String vertical) { this.vertical = vertical; }

    public UUID getScopeOrgId() { return scopeOrgId; }
    public void setScopeOrgId(UUID scopeOrgId) { this.scopeOrgId = scopeOrgId; }

    public String getTaxType() { return taxType; }
    public void setTaxType(String taxType) { this.taxType = taxType; }

    public BigDecimal getRate() { return rate; }
    public void setRate(BigDecimal rate) { this.rate = rate; }

    public Boolean getInclusive() { return inclusive; }
    public void setInclusive(Boolean inclusive) { this.inclusive = inclusive; }

    public LocalDateTime getValidFrom() { return validFrom; }
    public void setValidFrom(LocalDateTime validFrom) { this.validFrom = validFrom; }

    public String getNote() { return note; }
    public void setNote(String note) { this.note = note; }

    public String getCreatedBy() { return createdBy; }
    public void setCreatedBy(String createdBy) { this.createdBy = createdBy; }

    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }

    public String getUpdatedBy() { return updatedBy; }
    public void setUpdatedBy(String updatedBy) { this.updatedBy = updatedBy; }

    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}
