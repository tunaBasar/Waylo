package com.waylo.notificationservice.event;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

/** Superset of package-booking order-events (ORDER_PAID, ORDER_CANCELLED, ORDER_CREATED, ORDER_ITEM_REDEEMED). */
@JsonIgnoreProperties(ignoreUnknown = true)
public class OrderEvent extends BaseEvent {
    private UUID orderId;
    private UUID customerId;
    private String currency;
    private BigDecimal totalAmount;
    private List<Item> items;
    private boolean paid;
    private BigDecimal refundAmount;
    // Split-bill events (SPLIT_INVITED, SPLIT_SHARE_DECLINED, SPLIT_CONSENT_CODE, SPLIT_COMPLETED, SPLIT_EXPIRED), see SPLIT-BILL-CONTRACT.md.
    /** Who gets the notification (falls back to customerId). recipientIds is used when one event addresses everyone. */
    private UUID recipientId;
    private List<UUID> recipientIds;
    private String ownerDisplayName;
    private String payerDisplayName;
    private String participantDisplayName;
    private BigDecimal shareAmount;
    /** ISO instant, shown in Europe/Istanbul. */
    private String deadlineAt;
    /** One-time consent code: only for SPLIT_CONSENT_CODE, never logged (see toString). */
    private String consentCode;

    public OrderEvent() { super(); }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Item(String vertical, String description, String startsAt, String endsAt, BigDecimal amount,
                       UUID supplierOrganizationId, BigDecimal refundAmount) {
    }

    public UUID getOrderId() { return orderId; }
    public void setOrderId(UUID v) { this.orderId = v; }
    public UUID getCustomerId() { return customerId; }
    public void setCustomerId(UUID v) { this.customerId = v; }
    public String getCurrency() { return currency; }
    public void setCurrency(String v) { this.currency = v; }
    public BigDecimal getTotalAmount() { return totalAmount; }
    public void setTotalAmount(BigDecimal v) { this.totalAmount = v; }
    public List<Item> getItems() { return items; }
    public void setItems(List<Item> v) { this.items = v; }
    public boolean isPaid() { return paid; }
    public void setPaid(boolean v) { this.paid = v; }
    public BigDecimal getRefundAmount() { return refundAmount; }
    public void setRefundAmount(BigDecimal v) { this.refundAmount = v; }
    public UUID getRecipientId() { return recipientId; }
    public void setRecipientId(UUID v) { this.recipientId = v; }
    public List<UUID> getRecipientIds() { return recipientIds; }
    public void setRecipientIds(List<UUID> v) { this.recipientIds = v; }
    public String getOwnerDisplayName() { return ownerDisplayName; }
    public void setOwnerDisplayName(String v) { this.ownerDisplayName = v; }
    public String getPayerDisplayName() { return payerDisplayName; }
    public void setPayerDisplayName(String v) { this.payerDisplayName = v; }
    public String getParticipantDisplayName() { return participantDisplayName; }
    public void setParticipantDisplayName(String v) { this.participantDisplayName = v; }
    public BigDecimal getShareAmount() { return shareAmount; }
    public void setShareAmount(BigDecimal v) { this.shareAmount = v; }
    public String getDeadlineAt() { return deadlineAt; }
    public void setDeadlineAt(String v) { this.deadlineAt = v; }
    public String getConsentCode() { return consentCode; }
    public void setConsentCode(String v) { this.consentCode = v; }

    /** Error handlers log failed records: keep the consent code out of any log line. */
    @Override
    public String toString() {
        return "OrderEvent{eventId=" + getEventId() + ", eventType=" + getEventType() + ", orderId=" + orderId + "}";
    }
}
