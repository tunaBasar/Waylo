package com.waylo.packagebookingservice.specialrequest;

import com.waylo.packagebookingservice.event.BaseEvent;
import com.waylo.packagebookingservice.event.OutboxWriter;

import java.util.UUID;

/**
 * SPECIAL-REQUESTS-CONTRACT.md 3: the company answered a special request. Topic partner-events, token
 * specialRequestAnswered. Carries the item description, the decision and the company's note, never the request text.
 */
public class SpecialRequestAnsweredEvent extends BaseEvent {

    public static final String TOPIC = "partner-events";

    private UUID userId;
    private UUID organizationId;
    private UUID orderId;
    private String subjectName;
    /** ACCEPTED or DECLINED. */
    private String decision;
    private String reason;
    private String link;

    public SpecialRequestAnsweredEvent() { super("SPECIAL_REQUEST_ANSWERED", "package-booking-service"); }

    public SpecialRequestAnsweredEvent(UUID userId, UUID organizationId, UUID orderId, String subjectName, String decision,
                                       String reason) {
        this();
        this.userId = userId;
        this.organizationId = organizationId;
        this.orderId = orderId;
        this.subjectName = subjectName;
        this.decision = decision;
        this.reason = reason;
        this.link = "/orders";
    }

    public void writeTo(OutboxWriter outbox) {
        outbox.write("ORDER", orderId.toString(), TOPIC, orderId.toString(), this);
    }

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

    /** z7 (D139): DECLINED of an active item: its vertical, the last free-cancel instant, the paid amount (refunded in full until then). */
    private String vertical;
    private java.time.Instant freeCancelUntil;
    private java.math.BigDecimal paidAmount;
    private String currency;
    public String getVertical() { return vertical; }
    public void setVertical(String v) { this.vertical = v; }
    public java.time.Instant getFreeCancelUntil() { return freeCancelUntil; }
    public void setFreeCancelUntil(java.time.Instant v) { this.freeCancelUntil = v; }
    public java.math.BigDecimal getPaidAmount() { return paidAmount; }
    public void setPaidAmount(java.math.BigDecimal v) { this.paidAmount = v; }
    public String getCurrency() { return currency; }
    public void setCurrency(String v) { this.currency = v; }
}
