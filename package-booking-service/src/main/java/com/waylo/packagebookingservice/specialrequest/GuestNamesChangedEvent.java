package com.waylo.packagebookingservice.specialrequest;

import com.waylo.packagebookingservice.event.BaseEvent;
import com.waylo.packagebookingservice.event.OutboxWriter;

import java.util.UUID;

/**
 * SPECIAL-REQUESTS-CONTRACT.md 4.1: a customer changed the guest names of a paid hotel item. Topic partner-events, token
 * guestNamesChanged, for the hotel owners' mail. Names only (old and new, "1. oda: ..."), never the request text.
 */
public class GuestNamesChangedEvent extends BaseEvent {

    public static final String TOPIC = "partner-events";

    private UUID organizationId;
    private UUID orderId;
    private String subjectName;
    private String startsAt;
    private String oldNames;
    private String newNames;

    public GuestNamesChangedEvent() { super("GUEST_NAMES_CHANGED", "package-booking-service"); }

    public GuestNamesChangedEvent(UUID organizationId, UUID orderId, String subjectName, String startsAt, String oldNames, String newNames) {
        this();
        this.organizationId = organizationId;
        this.orderId = orderId;
        this.subjectName = subjectName;
        this.startsAt = startsAt;
        this.oldNames = oldNames;
        this.newNames = newNames;
    }

    public void writeTo(OutboxWriter outbox) {
        outbox.write("ORDER", orderId.toString(), TOPIC, orderId.toString(), this);
    }

    public UUID getOrganizationId() { return organizationId; }
    public void setOrganizationId(UUID v) { this.organizationId = v; }
    public UUID getOrderId() { return orderId; }
    public void setOrderId(UUID v) { this.orderId = v; }
    public String getSubjectName() { return subjectName; }
    public void setSubjectName(String v) { this.subjectName = v; }
    public String getStartsAt() { return startsAt; }
    public void setStartsAt(String v) { this.startsAt = v; }
    public String getOldNames() { return oldNames; }
    public void setOldNames(String v) { this.oldNames = v; }
    public String getNewNames() { return newNames; }
    public void setNewNames(String v) { this.newNames = v; }
}
