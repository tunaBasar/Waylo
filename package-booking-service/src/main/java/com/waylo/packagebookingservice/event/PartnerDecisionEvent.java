package com.waylo.packagebookingservice.event;

import java.util.UUID;

/**
 * PERSONA-FIXES 6.2 for travel agencies (DECISIONS-3112 8): one decision about an agency's document, tour or tour photo
 * for the owners' e-mail, topic partner-events, token partnerDecision. Same fields as bus-service's PartnerDecisionEvent.
 * subjectType DOCUMENT, TOUR (published or returned), TOUR_PHOTO (approved or rejected); notification-service mails TOUR and TOUR_PHOTO once its listener has the cases. subjectName is a label or a tour title.
 */
public class PartnerDecisionEvent extends BaseEvent {

    public static final String TOPIC = "partner-events";

    private UUID organizationId;
    private String subjectType;
    private String subjectName;
    /** APPROVED, REJECTED, RETURNED. */
    private String decision;
    private String reason;
    private String link;
    /** True when an APPROVED document was taken back; else null. */
    private Boolean revoked;

    public PartnerDecisionEvent() { super("PARTNER_DECISION", "package-booking-service"); }

    public PartnerDecisionEvent(UUID organizationId, String subjectType, String subjectName, String decision, String reason,
                                String link, boolean revoked) {
        this();
        this.organizationId = organizationId;
        this.subjectType = subjectType;
        this.subjectName = subjectName;
        this.decision = decision;
        this.reason = reason;
        this.link = link;
        if (revoked) this.revoked = Boolean.TRUE;
    }

    /** Into the outbox of the current transaction, keyed by the organization. */
    public void writeTo(OutboxWriter outbox) {
        outbox.write("ORGANIZATION", organizationId.toString(), TOPIC, organizationId.toString(), this);
    }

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
    public void setRevoked(Boolean v) { this.revoked = v; }
}
