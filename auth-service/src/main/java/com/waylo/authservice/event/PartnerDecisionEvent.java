package com.waylo.authservice.event;

import java.time.Instant;
import java.util.UUID;

/**
 * PERSONA-FIXES 6.2: a decision about an organization application (APPROVED, RETURNED, REJECTED, SUSPENDED) for the
 * owners' e-mail, topic partner-events, type token partnerDecision. subjectName is the organization name only.
 */
public class PartnerDecisionEvent {

    public static final String TOPIC = "partner-events";
    public static final String TYPE_TOKEN = "partnerDecision";

    private String eventId = UUID.randomUUID().toString();
    private String eventType = "PARTNER_DECISION";
    private Instant occurredAt = Instant.now();
    private String source = "auth-service";
    private UUID organizationId;
    private String subjectType;
    private String subjectName;
    private String decision;
    private String reason;
    private String link;
    /** HOTEL, CAR_RENTAL, BUS, TRAVEL_AGENCY: the approval mail says what comes next for this kind. Null on old events. */
    private String businessType;

    public PartnerDecisionEvent() { }

    public PartnerDecisionEvent(UUID organizationId, String subjectType, String subjectName, String decision, String reason, String link) {
        this.organizationId = organizationId;
        this.subjectType = subjectType;
        this.subjectName = subjectName;
        this.decision = decision;
        this.reason = reason;
        this.link = link;
    }

    /** One organization decision, written in the decision's transaction (keyed by the organization). */
    public static void write(OutboxWriter outbox, UUID organizationId, String organizationName, String decision, String reason) {
        write(outbox, organizationId, organizationName, decision, reason, null);
    }

    public static void write(OutboxWriter outbox, UUID organizationId, String organizationName, String decision, String reason,
                             String businessType) {
        PartnerDecisionEvent e = new PartnerDecisionEvent(organizationId, "ORGANIZATION", organizationName, decision, reason,
                "RETURNED".equals(decision) ? "/isletme/basvuru" : "/partner");
        e.businessType = businessType;
        outbox.write("ORGANIZATION", organizationId.toString(), TOPIC, organizationId.toString(), e);
    }

    public String getEventId() { return eventId; }
    public void setEventId(String v) { this.eventId = v; }
    public String getEventType() { return eventType; }
    public void setEventType(String v) { this.eventType = v; }
    public Instant getOccurredAt() { return occurredAt; }
    public void setOccurredAt(Instant v) { this.occurredAt = v; }
    public String getSource() { return source; }
    public void setSource(String v) { this.source = v; }
    public UUID getOrganizationId() { return organizationId; }
    public void setOrganizationId(UUID v) { this.organizationId = v; }
    public String getSubjectType() { return subjectType; }
    public void setSubjectType(String v) { this.subjectType = v; }
    public String getBusinessType() { return businessType; }
    public void setBusinessType(String v) { this.businessType = v; }
    public String getSubjectName() { return subjectName; }
    public void setSubjectName(String v) { this.subjectName = v; }
    public String getDecision() { return decision; }
    public void setDecision(String v) { this.decision = v; }
    public String getReason() { return reason; }
    public void setReason(String v) { this.reason = v; }
    public String getLink() { return link; }
    public void setLink(String v) { this.link = v; }
}
