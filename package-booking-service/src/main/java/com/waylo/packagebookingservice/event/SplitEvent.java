package com.waylo.packagebookingservice.event;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Common shape of the split bill events on order-events (SPLIT-BILL-CONTRACT.md sections 2 and 5), field names as
 * notification-service's OrderEvent reads them (API-DOCS.md "order-events (split bill)").
 * recipientId = the single recipient (splitInvited -> participant, splitShareDeclined -> owner, splitConsentCode ->
 * the share's participant, splitExpired -> one event per recipient with that person's refundAmount);
 * recipientIds = every recipient (always set, [recipientId] for single recipient events).
 * shareAmount = the share the event is about (the recipient's own share for completed/expired).
 * No consent code here: only {@link SplitConsentCodeEvent} carries it.
 */
public abstract class SplitEvent extends BaseEvent {

    private UUID orderId;
    private UUID ownerId;
    private UUID recipientId;
    private List<UUID> recipientIds;
    private String ownerDisplayName;
    private String participantDisplayName;
    private UUID shareId;
    private BigDecimal shareAmount;
    /** D145: how many people the share pays for (1 = as before). */
    private Integer shareParts;
    private String currency;
    private BigDecimal totalAmount;
    private Instant deadlineAt;
    private BigDecimal refundAmount;

    protected SplitEvent(String eventType) { super(eventType, "package-booking-service"); }

    public UUID getOrderId() { return orderId; }
    public void setOrderId(UUID orderId) { this.orderId = orderId; }
    public UUID getOwnerId() { return ownerId; }
    public void setOwnerId(UUID ownerId) { this.ownerId = ownerId; }
    public UUID getRecipientId() { return recipientId; }
    public void setRecipientId(UUID recipientId) { this.recipientId = recipientId; }
    public List<UUID> getRecipientIds() { return recipientIds; }
    public void setRecipientIds(List<UUID> recipientIds) { this.recipientIds = recipientIds; }
    public String getOwnerDisplayName() { return ownerDisplayName; }
    public void setOwnerDisplayName(String ownerDisplayName) { this.ownerDisplayName = ownerDisplayName; }
    public String getParticipantDisplayName() { return participantDisplayName; }
    public void setParticipantDisplayName(String participantDisplayName) { this.participantDisplayName = participantDisplayName; }
    public UUID getShareId() { return shareId; }
    public void setShareId(UUID shareId) { this.shareId = shareId; }
    public Integer getShareParts() { return shareParts; }
    public void setShareParts(Integer v) { this.shareParts = v; }
    public BigDecimal getShareAmount() { return shareAmount; }
    public void setShareAmount(BigDecimal shareAmount) { this.shareAmount = shareAmount; }
    public String getCurrency() { return currency; }
    public void setCurrency(String currency) { this.currency = currency; }
    public BigDecimal getTotalAmount() { return totalAmount; }
    public void setTotalAmount(BigDecimal totalAmount) { this.totalAmount = totalAmount; }
    public Instant getDeadlineAt() { return deadlineAt; }
    public void setDeadlineAt(Instant deadlineAt) { this.deadlineAt = deadlineAt; }
    public BigDecimal getRefundAmount() { return refundAmount; }
    public void setRefundAmount(BigDecimal refundAmount) { this.refundAmount = refundAmount; }
}
