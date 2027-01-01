package com.waylo.packagebookingservice.tour;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/** DECISIONS-3112-CONTRACT 8.1: a document of a travel agency (TÜRSAB belgesi, vergi levhası), reviewed by an admin. */
@Entity
@Table(name = "agency_documents")
public class AgencyDocument {

    /** PACKAGE_TOUR_INSURANCE (TOUR-TRUST-CONTRACT 1): documentNumber is the policy number, with insurer and period. */
    public enum Type { TURSAB_CERTIFICATE, TAX_CERTIFICATE, PACKAGE_TOUR_INSURANCE }

    public enum Status { PENDING, APPROVED, REJECTED }

    @Id public UUID id;
    @Column(name = "organization_id", nullable = false, updatable = false) public UUID organizationId;
    @Enumerated(EnumType.STRING) @Column(nullable = false, updatable = false) public Type type;
    @Column(name = "document_number", nullable = false) public String documentNumber;
    @Column(name = "valid_until") public LocalDate validUntil;
    @Column(name = "valid_from") public LocalDate validFrom;
    public String insurer;
    @Enumerated(EnumType.STRING) @Column(nullable = false) public Status status;
    @Column(name = "reject_reason") public String rejectReason;
    @Column(name = "file_name", nullable = false) public String fileName;
    @Column(name = "content_type", nullable = false) public String contentType;
    @Column(name = "size_bytes", nullable = false) public long sizeBytes;
    @Column(name = "storage_key", nullable = false, updatable = false) public String storageKey;
    @Column(name = "uploaded_by", nullable = false, updatable = false) public UUID uploadedBy;
    @Column(name = "reviewed_by") public UUID reviewedBy;
    @Column(name = "reviewed_at") public Instant reviewedAt;
    @Column(name = "created_at", nullable = false, updatable = false) public Instant createdAt;
}
