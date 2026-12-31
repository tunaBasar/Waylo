package com.waylo.carrentalservice.event;

import java.util.UUID;

/**
 * DECISIONS-3112 1.5: the renter's mail and app notification that the company recorded (or corrected) the return of the
 * car, topic partner-events like LicenceDecidedEvent. decision RECORDED or CORRECTED, subjectName NO_DAMAGE or DAMAGE.
 * No photos, no amounts.
 */
public class CarReturnNoticeEvent extends BaseEvent {

    private UUID userId;
    private UUID organizationId;
    private String decision;
    private String subjectName;
    private String link;

    public CarReturnNoticeEvent() { super("CAR_RETURN_RECORDED", "car-rental-service"); }

    public CarReturnNoticeEvent(UUID userId, UUID organizationId, boolean correction, String condition, String link) {
        this();
        this.userId = userId;
        this.organizationId = organizationId;
        this.decision = correction ? "CORRECTED" : "RECORDED";
        this.subjectName = condition;
        this.link = link;
    }

    /** Keyed by the renter, like the licence decision. */
    public void writeTo(OutboxWriter outbox) {
        outbox.write("USER", userId.toString(), PartnerDecisionEvent.TOPIC, userId.toString(), this);
    }

    public UUID getUserId() { return userId; }
    public void setUserId(UUID v) { this.userId = v; }
    public UUID getOrganizationId() { return organizationId; }
    public void setOrganizationId(UUID v) { this.organizationId = v; }
    public String getDecision() { return decision; }
    public void setDecision(String v) { this.decision = v; }
    public String getSubjectName() { return subjectName; }
    public void setSubjectName(String v) { this.subjectName = v; }
    public String getLink() { return link; }
    public void setLink(String v) { this.link = v; }
}
