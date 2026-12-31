package com.waylo.crmservice.event;

import java.util.UUID;

/**
 * group-request-events, token groupRequestUpdated (DECISIONS-3112-CONTRACT 7.3 mails). Carries no passenger, contact or
 * price data: the mail links to the request page.
 */
public class GroupRequestUpdatedEvent extends BaseEvent {
    public enum Kind { RECEIVED, OFFERED, ACCEPTED, DECLINED, EXPIRED, CLOSED }

    private UUID requestId;
    private UUID customerId;
    private String organizationName;
    private Kind kind;

    public GroupRequestUpdatedEvent() { super("GROUP_REQUEST_UPDATED", "crm-service"); }

    public GroupRequestUpdatedEvent(UUID requestId, UUID customerId, String organizationName, Kind kind) {
        this();
        this.requestId = requestId;
        this.customerId = customerId;
        this.organizationName = organizationName;
        this.kind = kind;
    }

    public UUID getRequestId() { return requestId; }
    public void setRequestId(UUID requestId) { this.requestId = requestId; }
    public UUID getCustomerId() { return customerId; }
    public void setCustomerId(UUID customerId) { this.customerId = customerId; }
    public String getOrganizationName() { return organizationName; }
    public void setOrganizationName(String organizationName) { this.organizationName = organizationName; }
    public Kind getKind() { return kind; }
    public void setKind(Kind kind) { this.kind = kind; }
}
