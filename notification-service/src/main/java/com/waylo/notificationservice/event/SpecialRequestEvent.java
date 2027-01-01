package com.waylo.notificationservice.event;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

import java.util.UUID;

/**
 * SPECIAL-REQUESTS-CONTRACT.md 3: partner-events token specialRequestAnswered (package-booking-service). userId is the
 * customer, subjectName the item description, decision ACCEPTED or DECLINED, reason the company's note. Never the request text.
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public class SpecialRequestEvent extends BaseEvent {

    private UUID userId;
    private UUID organizationId;
    private UUID orderId;
    private String subjectName;
    private String decision;
    private String reason;
    private String link;

    public SpecialRequestEvent() { super(); }

    public UUID getUserId() { return userId; }
    public void setUserId(UUID v) { this.userId = v; }
    public UUID getOrganizationId() { return organizationId; }
    public void setOrganizationId(UUID v) { this.organizationId = v; }
    public UUID getOrderId() { return orderId; }
    public void setOrderId(UUID v) { this.orderId = v; }
    public String getSubjectName() { return subjectName; }
    public void setSubjectName(String v) { this.subjectName = v; }
    public String getDecision() { return decision; }
    public void setDecision(String v) { this.decision = v; }
    public String getReason() { return reason; }
    public void setReason(String v) { this.reason = v; }
    public String getLink() { return link; }
    public void setLink(String v) { this.link = v; }
}
