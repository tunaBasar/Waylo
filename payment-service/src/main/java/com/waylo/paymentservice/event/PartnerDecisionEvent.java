package com.waylo.paymentservice.event;

import java.util.UUID;

/**
 * PERSONA-FIXES 6.2: a payout profile or bank account decision for the owners' e-mail, topic partner-events, token
 * partnerDecision (KafkaProducerConfig.TYPE_MAPPINGS). subjectName is never an IBAN or tax number.
 */
public class PartnerDecisionEvent extends BaseEvent {

    public static final String TOPIC = "partner-events";

    private UUID organizationId;
    /** PAYOUT_PROFILE or BANK_ACCOUNT. */
    private String subjectType;
    private String subjectName;
    /** APPROVED or REJECTED. */
    private String decision;
    private String reason;
    private String link;

    public PartnerDecisionEvent() { super("PARTNER_DECISION", "payment-service"); }

    public PartnerDecisionEvent(UUID organizationId, String subjectType, String subjectName, String decision, String reason, String link) {
        this();
        this.organizationId = organizationId;
        this.subjectType = subjectType;
        this.subjectName = subjectName;
        this.decision = decision;
        this.reason = reason;
        this.link = link;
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
}
