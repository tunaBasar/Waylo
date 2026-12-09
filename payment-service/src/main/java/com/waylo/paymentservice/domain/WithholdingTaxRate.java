package com.waylo.paymentservice.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

/** E-ticaret stopajı rate valid from a date (IYZICO-CONTRACT.md 9); a new rate is a new row. */
@Entity
@Table(name = "withholding_tax_rates")
public class WithholdingTaxRate {

    @Id
    @Column(name = "id", nullable = false, updatable = false)
    private UUID id;

    @Column(name = "valid_from", nullable = false, updatable = false)
    private LocalDate validFrom;

    @Column(name = "rate", nullable = false, precision = 6, scale = 4, updatable = false)
    private BigDecimal rate;

    @Column(name = "source_note", nullable = false, length = 500, updatable = false)
    private String sourceNote;

    public WithholdingTaxRate() {}

    public WithholdingTaxRate(UUID id, LocalDate validFrom, BigDecimal rate, String sourceNote) {
        this.id = id;
        this.validFrom = validFrom;
        this.rate = rate;
        this.sourceNote = sourceNote;
    }

    public UUID getId() { return id; }
    public LocalDate getValidFrom() { return validFrom; }
    public BigDecimal getRate() { return rate; }
    public String getSourceNote() { return sourceNote; }
}
