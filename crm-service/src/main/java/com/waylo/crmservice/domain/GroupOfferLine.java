package com.waylo.crmservice.domain;

import jakarta.persistence.*;

import java.math.BigDecimal;
import java.util.UUID;

/** One line of a group offer. unitPrice is VAT included; vatRate is shown on the offer (percent). */
@Entity
@Table(name = "group_offer_lines")
public class GroupOfferLine {

    @Id
    private UUID id;
    @Column(nullable = false)
    private int position;
    @Column(nullable = false, length = 300)
    private String description;
    @Column(nullable = false)
    private int quantity;
    @Column(name = "unit_price", nullable = false, precision = 14, scale = 2)
    private BigDecimal unitPrice;
    @Column(name = "vat_rate", nullable = false, precision = 5, scale = 2)
    private BigDecimal vatRate;

    @Column(name = "accommodation_tax_rate", nullable = false, precision = 5, scale = 2)
    private BigDecimal accommodationTaxRate = BigDecimal.ZERO;

    protected GroupOfferLine() {}

    public GroupOfferLine(int position, String description, int quantity, BigDecimal unitPrice, BigDecimal vatRate) {
        this.id = UUID.randomUUID();
        this.position = position;
        this.description = description;
        this.quantity = quantity;
        this.unitPrice = unitPrice;
        this.vatRate = vatRate;
    }

    public BigDecimal amount() {
        return unitPrice.multiply(BigDecimal.valueOf(quantity));
    }

    public UUID getId() { return id; }
    public int getPosition() { return position; }
    public String getDescription() { return description; }
    public int getQuantity() { return quantity; }
    public BigDecimal getUnitPrice() { return unitPrice; }
    public BigDecimal getVatRate() { return vatRate; }
    public BigDecimal getAccommodationTaxRate() { return accommodationTaxRate == null ? BigDecimal.ZERO : accommodationTaxRate; }

    /** COMPANY-CUSTOMERS-CONTRACT 1.1: percent, the unit price includes it like the VAT. */
    public GroupOfferLine withAccommodationTax(BigDecimal rate) {
        this.accommodationTaxRate = rate == null ? BigDecimal.ZERO : rate;
        return this;
    }
}
