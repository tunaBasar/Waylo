package com.waylo.packagebookingservice.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

/** DECISIONS-3112-CONTRACT 7.1: the company invoice data a customer saved for the next order (one row per customer). */
@Entity
@Table(name = "customer_invoice_profiles")
public class CustomerInvoiceProfile {

    @Id
    @Column(name = "customer_id", nullable = false, updatable = false)
    private UUID customerId;
    @Column(nullable = false, length = 200)
    private String title;
    @Column(name = "tax_office", nullable = false, length = 100)
    private String taxOffice;
    @Column(name = "tax_number", nullable = false, length = 11)
    private String taxNumber;
    @Column(nullable = false, length = 255)
    private String address;
    @Column(nullable = false, length = 254)
    private String email;
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected CustomerInvoiceProfile() {}

    public CustomerInvoiceProfile(UUID customerId) {
        this.customerId = customerId;
    }

    public void update(String title, String taxOffice, String taxNumber, String address, String email, Instant now) {
        this.title = title;
        this.taxOffice = taxOffice;
        this.taxNumber = taxNumber;
        this.address = address;
        this.email = email;
        this.updatedAt = now;
    }

    public UUID getCustomerId() { return customerId; }

    /** COMPANY-CUSTOMERS-CONTRACT 3.1 and 3.4 (V46): the kind used last and the "Muhasebeye gönder" address. */
    @Column(name = "last_kind", length = 10)
    private String lastKind;
    @Column(name = "accounting_email", length = 254)
    private String accountingEmail;

    public String getLastKind() { return lastKind; }
    public void setLastKind(String lastKind) { this.lastKind = lastKind; }
    public String getAccountingEmail() { return accountingEmail; }
    public void setAccountingEmail(String accountingEmail) { this.accountingEmail = accountingEmail; }
    public String getTitle() { return title; }
    public String getTaxOffice() { return taxOffice; }
    public String getTaxNumber() { return taxNumber; }
    public String getAddress() { return address; }
    public String getEmail() { return email; }
}
