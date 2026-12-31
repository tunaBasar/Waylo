package com.waylo.carrentalservice.event;

import java.util.UUID;

/**
 * PERSONA-FIXES 6.2: one decision about a partner (document, publication, ...) for the owners' e-mail, topic partner-events.
 * subjectName is a name only (document type label, hotel name), never a number or a person's identity data.
 */
public class PartnerDecisionEvent extends BaseEvent {

    public static final String TOPIC = "partner-events";

    private UUID organizationId;
    /** ORGANIZATION, DOCUMENT, PUBLICATION, PAYOUT_PROFILE, BANK_ACCOUNT. */
    private String subjectType;
    private String subjectName;
    /** APPROVED, REJECTED, RETURNED, SUSPENDED. */
    private String decision;
    private String reason;
    /** App path of the screen the owner acts on, e.g. /partner/documents. */
    private String link;
    /** True when an APPROVED document was taken back (decision REJECTED, the mail says "onayı geri alındı"); else null. */
    private Boolean revoked;

    public PartnerDecisionEvent() { super("PARTNER_DECISION", "car-rental-service"); }

    public PartnerDecisionEvent(UUID organizationId, String subjectType, String subjectName, String decision, String reason, String link) {
        this();
        this.organizationId = organizationId;
        this.subjectType = subjectType;
        this.subjectName = subjectName;
        this.decision = decision;
        this.reason = reason;
        this.link = link;
    }

    /** Writes this decision into the outbox of the current transaction, keyed by the organization (order per organization). */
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
    public Boolean getRevoked() { return revoked; }
    public void setRevoked(Boolean v) { this.revoked = v; }

    /** A document decision; revoked marks a rejection after approval. */
    public static PartnerDecisionEvent document(UUID organizationId, String documentName, boolean approved, boolean revoked,
                                                String reason, String link) {
        PartnerDecisionEvent e = new PartnerDecisionEvent(organizationId, "DOCUMENT", documentName,
                approved ? "APPROVED" : "REJECTED", reason, link);
        if (revoked) e.setRevoked(Boolean.TRUE);
        return e;
    }

    public String getLink() { return link; }
    public void setLink(String v) { this.link = v; }
}
