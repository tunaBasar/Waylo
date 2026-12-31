package com.waylo.carrentalservice.domain;

import jakarta.persistence.*;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

@Entity
@Table(name = "driver_licences")
public class DriverLicence extends Audited {
    @Id public UUID id;
    @Column(name = "user_id", nullable = false, unique = true) public UUID userId;
    @Column(name = "full_name", nullable = false) public String fullName;
    @Column(name = "licence_class", nullable = false) public String licenceClass;
    @Column(name = "birth_date", nullable = false) public LocalDate birthDate;
    @Column(name = "issue_date", nullable = false) public LocalDate issueDate;
    @Column(name = "expiry_date", nullable = false) public LocalDate expiryDate;
    @Column(name = "front_storage_key", nullable = false) public String frontStorageKey;
    @Column(name = "front_content_type", nullable = false) public String frontContentType;
    @Column(name = "back_storage_key", nullable = false) public String backStorageKey;
    @Column(name = "back_content_type", nullable = false) public String backContentType;
    @Enumerated(EnumType.STRING) @Column(nullable = false) public LicenceStatus status;
    @Column(name = "reject_reason") public String rejectReason;
    @Column(name = "reviewed_by") public UUID reviewedBy;
    @Column(name = "reviewed_at") public Instant reviewedAt;
    /** Time of the latest upload (first or again after a rejection), V12; createdAt stays the first one. */
    @Column(name = "submitted_at", nullable = false) public Instant submittedAt;
    /** DECISIONS-3112 2.5 (V14): ISO country of issue, TR by default; foreign licences may have class OTHER until review. */
    @Column(nullable = false) public String country = "TR";
    /** Optional third image: translation or international driving permit. */
    @Column(name = "extra_storage_key") public String extraStorageKey;
    @Column(name = "extra_content_type") public String extraContentType;
}
