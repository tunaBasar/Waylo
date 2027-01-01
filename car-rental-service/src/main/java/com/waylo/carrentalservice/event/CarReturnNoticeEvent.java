package com.waylo.carrentalservice.event;

import java.util.UUID;

/**
 * DECISIONS-3112 1.5: the renter's mail and app notification that the company recorded (or corrected) the return of the
 * car, topic partner-events like LicenceDecidedEvent. decision RECORDED or CORRECTED, subjectName NO_DAMAGE or DAMAGE.
 * No photos. Lane 2 C: the extra amounts of the record (type and amount, information only) and the currency.
 */
public class CarReturnNoticeEvent extends BaseEvent {

    private UUID userId;
    private UUID organizationId;
    private String decision;
    private String subjectName;
    private String link;
    /** "LATE=500.00;FUEL=300.00" (types of RentalReturnService.CHARGE_TYPES), empty without extra amounts. */
    private String amounts;
    private String currency;

    public CarReturnNoticeEvent() { super("CAR_RETURN_RECORDED", "car-rental-service"); }

    public CarReturnNoticeEvent(UUID userId, UUID organizationId, boolean correction, String condition, String link,
                                java.util.List<com.waylo.carrentalservice.service.RentalReturnService.Charge> charges,
                                String currency) {
        this(userId, organizationId, correction, condition, link);
        this.amounts = charges == null ? "" : String.join(";", charges.stream()
                .map(c -> c.type() + "=" + c.amount().setScale(2).toPlainString()).toList());
        this.currency = currency;
    }

    public String getAmounts() { return amounts; }
    public void setAmounts(String v) { this.amounts = v; }
    public String getCurrency() { return currency; }
    public void setCurrency(String v) { this.currency = v; }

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
