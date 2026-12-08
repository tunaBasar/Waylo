package com.waylo.paymentservice.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;

import java.time.Instant;
import java.util.UUID;

/**
 * IYZICO-CONTRACT.md 2.1: the data an iyzico sub-merchant is created from. TCKN and VKN are stored as ciphertext only
 * (IbanCrypto key), screens get the last four digits.
 */
@Entity
@Table(name = "payout_profiles")
public class PayoutProfile {

    public enum LegalForm { PERSONAL, PRIVATE_COMPANY, LIMITED_OR_JOINT_STOCK_COMPANY }

    public enum Status { DRAFT, SUBMITTED, ACTIVE, REJECTED, SYNC_FAILED }

    public enum Withholding { WITHHOLD, EXEMPT }

    @Id
    @Column(name = "id", updatable = false, nullable = false)
    private UUID id;

    @Column(name = "organization_id", nullable = false, updatable = false, unique = true)
    private UUID organizationId;

    @Enumerated(EnumType.STRING)
    @Column(name = "legal_form", nullable = false, length = 32)
    private LegalForm legalForm;

    @Column(name = "legal_title", nullable = false, length = 200)
    private String legalTitle;

    @Column(name = "contact_first_name", nullable = false, length = 100)
    private String contactFirstName;

    @Column(name = "contact_last_name", nullable = false, length = 100)
    private String contactLastName;

    @Column(name = "identity_ciphertext", nullable = false, columnDefinition = "text")
    private String identityCiphertext;

    @Column(name = "identity_last4", nullable = false, length = 4, columnDefinition = "bpchar(4)")
    private String identityLast4;

    @Column(name = "tax_office", length = 100)
    private String taxOffice;

    @Column(name = "tax_number_ciphertext", columnDefinition = "text")
    private String taxNumberCiphertext;

    @Column(name = "tax_number_last4", length = 4, columnDefinition = "bpchar(4)")
    private String taxNumberLast4;

    @Column(name = "address", nullable = false, length = 255)
    private String address;

    @Column(name = "city", nullable = false, length = 100)
    private String city;

    @Column(name = "email", nullable = false, length = 200)
    private String email;

    @Column(name = "gsm_number", nullable = false, length = 16)
    private String gsmNumber;

    @Enumerated(EnumType.STRING)
    @Column(name = "withholding_status", nullable = false, length = 8)
    private Withholding withholdingStatus;

    @Column(name = "exemption_reason", length = 500)
    private String exemptionReason;

    @Column(name = "exemption_document_id")
    private UUID exemptionDocumentId;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 16)
    private Status status;

    @Column(name = "reject_reason", length = 500)
    private String rejectReason;

    @Column(name = "last_sync_error", length = 500)
    private String lastSyncError;

    @Column(name = "reviewed_by")
    private UUID reviewedBy;

    @Column(name = "reviewed_at")
    private Instant reviewedAt;

    @Version
    @Column(name = "version", nullable = false)
    private Long version;

    @Column(name = "created_by", nullable = false, updatable = false)
    private UUID createdBy;

    @Column(name = "updated_by", nullable = false)
    private UUID updatedBy;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    public PayoutProfile() {}

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public UUID getOrganizationId() { return organizationId; }
    public void setOrganizationId(UUID organizationId) { this.organizationId = organizationId; }
    public LegalForm getLegalForm() { return legalForm; }
    public void setLegalForm(LegalForm legalForm) { this.legalForm = legalForm; }
    public String getLegalTitle() { return legalTitle; }
    public void setLegalTitle(String legalTitle) { this.legalTitle = legalTitle; }
    public String getContactFirstName() { return contactFirstName; }
    public void setContactFirstName(String contactFirstName) { this.contactFirstName = contactFirstName; }
    public String getContactLastName() { return contactLastName; }
    public void setContactLastName(String contactLastName) { this.contactLastName = contactLastName; }
    public String getIdentityCiphertext() { return identityCiphertext; }
    public void setIdentityCiphertext(String identityCiphertext) { this.identityCiphertext = identityCiphertext; }
    public String getIdentityLast4() { return identityLast4; }
    public void setIdentityLast4(String identityLast4) { this.identityLast4 = identityLast4; }
    public String getTaxOffice() { return taxOffice; }
    public void setTaxOffice(String taxOffice) { this.taxOffice = taxOffice; }
    public String getTaxNumberCiphertext() { return taxNumberCiphertext; }
    public void setTaxNumberCiphertext(String taxNumberCiphertext) { this.taxNumberCiphertext = taxNumberCiphertext; }
    public String getTaxNumberLast4() { return taxNumberLast4; }
    public void setTaxNumberLast4(String taxNumberLast4) { this.taxNumberLast4 = taxNumberLast4; }
    public String getAddress() { return address; }
    public void setAddress(String address) { this.address = address; }
    public String getCity() { return city; }
    public void setCity(String city) { this.city = city; }
    public String getEmail() { return email; }
    public void setEmail(String email) { this.email = email; }
    public String getGsmNumber() { return gsmNumber; }
    public void setGsmNumber(String gsmNumber) { this.gsmNumber = gsmNumber; }
    public Withholding getWithholdingStatus() { return withholdingStatus; }
    public void setWithholdingStatus(Withholding withholdingStatus) { this.withholdingStatus = withholdingStatus; }
    public String getExemptionReason() { return exemptionReason; }
    public void setExemptionReason(String exemptionReason) { this.exemptionReason = exemptionReason; }
    public UUID getExemptionDocumentId() { return exemptionDocumentId; }
    public void setExemptionDocumentId(UUID exemptionDocumentId) { this.exemptionDocumentId = exemptionDocumentId; }
    public Status getStatus() { return status; }
    public void setStatus(Status status) { this.status = status; }
    public String getRejectReason() { return rejectReason; }
    public void setRejectReason(String rejectReason) { this.rejectReason = rejectReason; }
    public String getLastSyncError() { return lastSyncError; }
    public void setLastSyncError(String lastSyncError) { this.lastSyncError = lastSyncError; }
    public UUID getReviewedBy() { return reviewedBy; }
    public void setReviewedBy(UUID reviewedBy) { this.reviewedBy = reviewedBy; }
    public Instant getReviewedAt() { return reviewedAt; }
    public void setReviewedAt(Instant reviewedAt) { this.reviewedAt = reviewedAt; }
    public Long getVersion() { return version; }
    public UUID getCreatedBy() { return createdBy; }
    public void setCreatedBy(UUID createdBy) { this.createdBy = createdBy; }
    public UUID getUpdatedBy() { return updatedBy; }
    public void setUpdatedBy(UUID updatedBy) { this.updatedBy = updatedBy; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}
