package com.waylo.carrentalservice.event;

import java.util.UUID;

/**
 * PERSONA-FIXES 6.2: a driver licence decision for the customer (app list and e-mail), topic partner-events.
 * Carries no licence number, birth date or other licence data.
 */
public class LicenceDecidedEvent extends BaseEvent {

    private UUID userId;
    /** APPROVED or REJECTED. */
    private String decision;
    private String reason;
    /** DECISIONS-3112 2.2: on a rejection, the nearest deadline of a rental waiting for this licence, else null. */
    private java.time.Instant deadline;

    public LicenceDecidedEvent() { super("LICENCE_DECIDED", "car-rental-service"); }

    public LicenceDecidedEvent(UUID userId, String decision, String reason) {
        this();
        this.userId = userId;
        this.decision = decision;
        this.reason = reason;
    }

    public UUID getUserId() { return userId; }
    public void setUserId(UUID v) { this.userId = v; }
    public String getDecision() { return decision; }
    public void setDecision(String v) { this.decision = v; }
    public String getReason() { return reason; }
    public void setReason(String v) { this.reason = v; }
    public java.time.Instant getDeadline() { return deadline; }
    public void setDeadline(java.time.Instant v) { this.deadline = v; }
}
