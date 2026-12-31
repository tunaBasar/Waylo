package com.waylo.packagebookingservice.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

/**
 * DECISIONS-3112-CONTRACT 7.1: the invoice data of one order, a snapshot. Written only while the order is PENDING
 * (OrderInvoiceService), never changed by a later profile change. Company fields are null for PERSONAL.
 */
@Entity
@Table(name = "order_invoices")
public class OrderInvoice {

    public enum Kind { PERSONAL, COMPANY }

    @Id
    @Column(name = "order_id", nullable = false, updatable = false)
    private UUID orderId;
    @Column(name = "customer_id", nullable = false, updatable = false)
    private UUID customerId;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private Kind kind;
    @Column(length = 200)
    private String title;
    @Column(name = "tax_office", length = 100)
    private String taxOffice;
    @Column(name = "tax_number", length = 11)
    private String taxNumber;
    @Column(length = 255)
    private String address;
    @Column(length = 254)
    private String email;
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected OrderInvoice() {}

    public OrderInvoice(UUID orderId, UUID customerId, Instant now) {
        this.orderId = orderId;
        this.customerId = customerId;
        this.kind = Kind.PERSONAL;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public void personal(Instant now) {
        set(Kind.PERSONAL, null, null, null, null, null, now);
    }

    public void company(String title, String taxOffice, String taxNumber, String address, String email, Instant now) {
        set(Kind.COMPANY, title, taxOffice, taxNumber, address, email, now);
    }

    private void set(Kind kind, String title, String taxOffice, String taxNumber, String address, String email, Instant now) {
        this.kind = kind;
        this.title = title;
        this.taxOffice = taxOffice;
        this.taxNumber = taxNumber;
        this.address = address;
        this.email = email;
        this.updatedAt = now;
    }

    public UUID getOrderId() { return orderId; }
    public UUID getCustomerId() { return customerId; }
    public Kind getKind() { return kind; }
    public String getTitle() { return title; }
    public String getTaxOffice() { return taxOffice; }
    public String getTaxNumber() { return taxNumber; }
    public String getAddress() { return address; }
    public String getEmail() { return email; }
    public Instant getUpdatedAt() { return updatedAt; }
}
