package com.waylo.notificationservice.event;

import java.util.UUID;

/** group-request-events (DECISIONS-3112-CONTRACT 7.3). kind: RECEIVED | OFFERED | ACCEPTED | DECLINED | EXPIRED | CLOSED. */
@com.fasterxml.jackson.annotation.JsonIgnoreProperties(ignoreUnknown = true)
public class GroupRequestUpdatedEvent extends BaseEvent {
    private UUID requestId;
    private UUID customerId;
    private String organizationName;
    private String kind;

    public GroupRequestUpdatedEvent() { super("GROUP_REQUEST_UPDATED", "crm-service"); }

    public UUID getRequestId() { return requestId; }
    public void setRequestId(UUID requestId) { this.requestId = requestId; }
    public UUID getCustomerId() { return customerId; }
    public void setCustomerId(UUID customerId) { this.customerId = customerId; }
    public String getOrganizationName() { return organizationName; }
    public void setOrganizationName(String organizationName) { this.organizationName = organizationName; }
    public String getKind() { return kind; }
    public void setKind(String kind) { this.kind = kind; }
}
