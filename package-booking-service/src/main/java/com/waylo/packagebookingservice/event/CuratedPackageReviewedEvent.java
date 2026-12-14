package com.waylo.packagebookingservice.event;

import java.util.UUID;

/**
 * D118 (CURATED-PACKAGES-CONTRACT.md 9): one admin decision on a PARTNER curated package, for the partner review mails.
 * Topic curated-package-events, Kafka type token "curatedPackageReviewed". Never published for WAYLO packages.
 */
public class CuratedPackageReviewedEvent extends BaseEvent {

    public static final String PUBLISHED = "PUBLISHED";
    public static final String REJECTED = "REJECTED";
    public static final String TAKEN_DOWN = "TAKEN_DOWN";

    private UUID packageId;
    private UUID organizationId;
    private String title;
    private String decision;
    private String reason;

    public CuratedPackageReviewedEvent() { super("CURATED_PACKAGE_REVIEWED", "package-booking-service"); }

    public CuratedPackageReviewedEvent(UUID packageId, UUID organizationId, String title, String decision, String reason) {
        this();
        this.packageId = packageId;
        this.organizationId = organizationId;
        this.title = title;
        this.decision = decision;
        this.reason = reason;
    }

    public UUID getPackageId() { return packageId; }
    public void setPackageId(UUID packageId) { this.packageId = packageId; }
    public UUID getOrganizationId() { return organizationId; }
    public void setOrganizationId(UUID organizationId) { this.organizationId = organizationId; }
    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }
    public String getDecision() { return decision; }
    public void setDecision(String decision) { this.decision = decision; }
    public String getReason() { return reason; }
    public void setReason(String reason) { this.reason = reason; }
}
