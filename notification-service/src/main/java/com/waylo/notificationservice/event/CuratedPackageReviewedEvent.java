package com.waylo.notificationservice.event;

import java.util.UUID;

/**
 * curated-package-events, type token curatedPackageReviewed (CURATED-PACKAGES-CONTRACT.md section 9).
 * decision: PUBLISHED | REJECTED | TAKEN_DOWN. reason is the admin's own text (null when PUBLISHED).
 */
@com.fasterxml.jackson.annotation.JsonIgnoreProperties(ignoreUnknown = true)
public class CuratedPackageReviewedEvent extends BaseEvent {
    private UUID packageId;
    private UUID organizationId;
    private String title;
    private String decision;
    private String reason;

    public CuratedPackageReviewedEvent() { super("CURATED_PACKAGE_REVIEWED", "package-booking-service"); }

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
