package com.waylo.notificationservice.event;

import java.util.UUID;

/** support-events (RM-36). Carries no reply text on purpose. kind: ANSWERED | CLOSED (customer mail) | CREATED | CUSTOMER_MESSAGE (partner mail), authorRole: PARTNER | ADMIN | CUSTOMER. */
@com.fasterxml.jackson.annotation.JsonIgnoreProperties(ignoreUnknown = true)
public class SupportCaseUpdatedEvent extends BaseEvent {
    private UUID caseId;
    private UUID customerId;
    private UUID orderId;
    private String subject;
    private String kind;
    private String authorRole;
    private UUID supplierOrganizationId;
    /** crm SupportCaseUpdatedEvent.topic (nullable): GENERAL, BEFORE_ORDER, ACCESSIBILITY, BUSINESS, PERSONAL_DATA, DATE_CHANGE (V15, with an order). */
    private String topic;

    public String getTopic() { return topic; }
    public void setTopic(String topic) { this.topic = topic; }

    public SupportCaseUpdatedEvent() { super("SUPPORT_CASE_UPDATED", "crm-service"); }

    public UUID getCaseId() { return caseId; }
    public void setCaseId(UUID caseId) { this.caseId = caseId; }
    public UUID getCustomerId() { return customerId; }
    public void setCustomerId(UUID customerId) { this.customerId = customerId; }
    public UUID getOrderId() { return orderId; }
    public void setOrderId(UUID orderId) { this.orderId = orderId; }
    public String getSubject() { return subject; }
    public void setSubject(String subject) { this.subject = subject; }
    public String getKind() { return kind; }
    public void setKind(String kind) { this.kind = kind; }
    public String getAuthorRole() { return authorRole; }
    public void setAuthorRole(String authorRole) { this.authorRole = authorRole; }
    public UUID getSupplierOrganizationId() { return supplierOrganizationId; }
    public void setSupplierOrganizationId(UUID v) { this.supplierOrganizationId = v; }
}
