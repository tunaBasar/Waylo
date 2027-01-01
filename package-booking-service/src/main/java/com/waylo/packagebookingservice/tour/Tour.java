package com.waylo.packagebookingservice.tour;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

/**
 * DECISIONS-3112-CONTRACT 8.2: a package tour of a travel agency. The partner edits a DRAFT, sends it (PENDING_REVIEW),
 * an admin publishes it or returns it with a reason (REJECTED). Lists (places, plan, included, not included) are JSON.
 * freeCancelDays: free until N days before the departure (1..30, Paket Tur Sözleşmeleri Yönetmeliği m.16), then no refund.
 */
@Entity
@Table(name = "tours")
public class Tour {

    public enum Status { DRAFT, PENDING_REVIEW, PUBLISHED, REJECTED, ARCHIVED }

    @Id public UUID id;
    @Column(name = "organization_id", nullable = false, updatable = false) public UUID organizationId;
    @Column(name = "agency_name", nullable = false) public String agencyName;
    @Enumerated(EnumType.STRING) @Column(nullable = false) public Status status;
    @Column(name = "rejection_reason") public String rejectionReason;
    @Column(nullable = false) public String title;
    @Column(nullable = false) public String summary;
    public String description;
    @Column(name = "departure_city", nullable = false) public String departureCity;
    @Column(name = "places_json", nullable = false) public String placesJson = "[]";
    @Column(nullable = false) public short days;
    @Column(nullable = false) public short nights;
    @Column(name = "plan_json", nullable = false) public String planJson = "[]";
    @Column(name = "included_json", nullable = false) public String includedJson = "[]";
    @Column(name = "excluded_json", nullable = false) public String excludedJson = "[]";
    @Column(name = "meeting_point") public String meetingPoint;
    public String languages;
    @Column(name = "min_age") public Short minAge;
    @Column(name = "max_age") public Short maxAge;
    @Column(name = "accessibility_note") public String accessibilityNote;
    @Column(name = "free_cancel_days", nullable = false) public Short freeCancelDays = 30;
    @Column(name = "price_adult", nullable = false) public BigDecimal priceAdult;
    @Column(name = "price_child") public BigDecimal priceChild;
    @Column(name = "child_max_age") public Short childMaxAge;
    @Column(name = "single_supplement") public BigDecimal singleSupplement;
    /** V49 (TOUR-TRUST-CONTRACT 2): optional buyer facts. */
    public String hotel;
    public String vehicle;
    @Column(name = "roommate_rule") public String roommateRule;
    /** V59: sales of a departure close this many hours before its start (2..168, default 24). */
    @Column(name = "sales_close_hours", nullable = false) public Short salesCloseHours = 24;
    @Column(name = "trip_phone") public String tripPhone;
    @Column(name = "complaint_contact") public String complaintContact;
    @Column(nullable = false, columnDefinition = "bpchar(3)") public String currency = "TRY";
    @Column(name = "created_by", nullable = false, updatable = false) public UUID createdBy;
    @Column(name = "created_at", nullable = false, updatable = false) public Instant createdAt;
    @Column(name = "updated_at", nullable = false) public Instant updatedAt;
    @Column(name = "submitted_at") public Instant submittedAt;
    @Column(name = "published_at") public Instant publishedAt;
    @Version public long version;
}
