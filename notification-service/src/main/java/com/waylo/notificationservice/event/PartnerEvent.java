package com.waylo.notificationservice.event;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

import java.util.UUID;

/**
 * partner-events (PERSONA-FIXES 6.2), tokens partnerDecision and licenceDecided. PARTNER_DECISION: organizationId,
 * subjectType (ORGANIZATION, DOCUMENT, PUBLICATION, PAYOUT_PROFILE, BANK_ACCOUNT), subjectName, decision
 * (APPROVED, REJECTED, RETURNED, SUSPENDED), reason, link. LICENCE_DECIDED: userId, decision, reason.
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public class PartnerEvent extends BaseEvent {

    private UUID organizationId;
    private String subjectType;
    private String subjectName;
    private String decision;
    private String reason;
    private String link;
    private UUID userId;
    /** PARTNER_DECISION DOCUMENT REJECTED after an approval. */
    private Boolean revoked;

    public PartnerEvent() { super(); }

    public UUID getOrganizationId() { return organizationId; }
    public void setOrganizationId(UUID v) { this.organizationId = v; }
    public String getSubjectType() { return subjectType; }
    public void setSubjectType(String v) { this.subjectType = v; }
    public String getSubjectName() { return subjectName; }
    public void setSubjectName(String v) { this.subjectName = v; }
    public String getDecision() { return decision; }
    public void setDecision(String v) { this.decision = v; }
    public String getReason() { return reason; }
    public void setReason(String v) { this.reason = v; }
    public String getLink() { return link; }
    public void setLink(String v) { this.link = v; }
    public Boolean getRevoked() { return revoked; }
    /** ORGANIZATION APPROVED: HOTEL, CAR_RENTAL, BUS, TRAVEL_AGENCY (null on old events). */
    private String businessType;
    public String getBusinessType() { return businessType; }
    public void setBusinessType(String v) { this.businessType = v; }
    public void setRevoked(Boolean v) { this.revoked = v; }
    /** LICENCE_DECIDED REJECTED (DECISIONS-3112 2.2): nearest deadline of a rental waiting for the licence, else null. */
    private java.time.Instant deadline;
    /** CAR_RETURN_RECORDED (car return lane 2 C): "LATE=500.00;FUEL=300.00" and their currency, information only. */
    private String amounts;
    private String currency;
    public String getAmounts() { return amounts; }
    public void setAmounts(String v) { this.amounts = v; }
    public String getCurrency() { return currency; }
    public void setCurrency(String v) { this.currency = v; }
    public java.time.Instant getDeadline() { return deadline; }
    public void setDeadline(java.time.Instant v) { this.deadline = v; }
    public UUID getUserId() { return userId; }
    public void setUserId(UUID v) { this.userId = v; }
}
