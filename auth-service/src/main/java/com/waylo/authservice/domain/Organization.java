package com.waylo.authservice.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.Instant;
import java.util.Objects;
import java.util.UUID;

/** A business/tenant, not a hotel or an individual user. */
@Entity
@Table(name = "organizations")
public class Organization {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    @Column(nullable = false, updatable = false)
    private UUID id;

    @NotBlank
    @Size(max = 255)
    @Column(nullable = false, length = 255)
    private String name;

    @NotNull
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private OrganizationStatus status = OrganizationStatus.PENDING;

    @Version
    @Column(nullable = false)
    private long version;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Enumerated(EnumType.STRING)
    @Column(name = "business_type", nullable = false, length = 20)
    private BusinessType businessType = BusinessType.HOTEL;

    @Enumerated(EnumType.STRING)
    @Column(name = "legal_type", nullable = false, length = 20)
    private LegalType legalType = LegalType.COMPANY;

    @Column(name = "contact_name", length = 120)
    private String contactName;

    @Column(name = "contact_title", length = 80)
    private String contactTitle;

    @Column(name = "contact_phone", length = 20)
    private String contactPhone;

    @Column(name = "submitted_at")
    private Instant submittedAt;

    /** Reason of the last admin decision (return or suspend), shown to the applicant (contract 5.2). */
    @Column(name = "status_reason", length = 500)
    private String statusReason;

    @Column(name = "status_changed_by")
    private UUID statusChangedBy;

    @Column(name = "status_changed_at")
    private Instant statusChangedAt;

    protected Organization() {}

    public Organization(String name) {
        setName(name);
    }

    public Organization(String name, BusinessType businessType, LegalType legalType) {
        setName(name);
        setBusinessType(businessType);
        setLegalType(legalType);
    }

    public UUID getId() { return id; }
    public String getName() { return name; }
    public OrganizationStatus getStatus() { return status; }
    public long getVersion() { return version; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public BusinessType getBusinessType() { return businessType; }
    public LegalType getLegalType() { return legalType; }

    public String getContactName() { return contactName; }
    public String getContactTitle() { return contactTitle; }
    public String getContactPhone() { return contactPhone; }
    public Instant getSubmittedAt() { return submittedAt; }

    public void setContact(String contactName, String contactTitle, String contactPhone) {
        this.contactName = contactName;
        this.contactTitle = contactTitle;
        this.contactPhone = contactPhone;
    }

    public void setSubmittedAt(Instant submittedAt) { this.submittedAt = submittedAt; }

    public String getStatusReason() { return statusReason; }
    public UUID getStatusChangedBy() { return statusChangedBy; }
    public Instant getStatusChangedAt() { return statusChangedAt; }

    /** Records an admin decision: the reason (null for an approval), the admin and the time. */
    public void recordDecision(String reason, UUID adminId, Instant at) {
        this.statusReason = reason;
        this.statusChangedBy = adminId;
        this.statusChangedAt = at;
    }

    public void setName(String name) {
        if (name == null || name.isBlank() || name.length() > 255) {
            throw new IllegalArgumentException("Organization name must contain 1 to 255 characters");
        }
        this.name = name.strip();
    }

    public void setStatus(OrganizationStatus status) {
        this.status = Objects.requireNonNull(status, "Organization status is required");
    }

    public void setBusinessType(BusinessType businessType) {
        this.businessType = Objects.requireNonNull(businessType, "businessType is required");
    }

    public void setLegalType(LegalType legalType) {
        this.legalType = Objects.requireNonNull(legalType, "legalType is required");
    }
}
