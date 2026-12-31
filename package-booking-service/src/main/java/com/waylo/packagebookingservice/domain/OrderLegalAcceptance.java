package com.waylo.packagebookingservice.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

/** DECISIONS-3112 6.4: one stored acceptance of the pre-information form and distance sales contract (V34). Never updated. */
@Entity
@Table(name = "order_legal_acceptances")
public class OrderLegalAcceptance {

    @Id
    @Column(name = "id", updatable = false, nullable = false)
    private UUID id;

    @Column(name = "order_id", nullable = false, updatable = false)
    private UUID orderId;

    @Column(name = "share_id", updatable = false)
    private UUID shareId;

    @Column(name = "user_id", nullable = false, updatable = false)
    private UUID userId;

    @Column(name = "document_version", nullable = false, updatable = false, length = 64)
    private String documentVersion;

    @Column(name = "channel", nullable = false, updatable = false, length = 8)
    private String channel;

    @Column(name = "accepted_at", nullable = false, updatable = false)
    private Instant acceptedAt;

    public OrderLegalAcceptance() {}

    @PrePersist
    void assignId() {
        if (id == null) id = UUID.randomUUID();
    }

    public UUID getId() { return id; }
    public UUID getOrderId() { return orderId; }
    public void setOrderId(UUID orderId) { this.orderId = orderId; }
    public UUID getShareId() { return shareId; }
    public void setShareId(UUID shareId) { this.shareId = shareId; }
    public UUID getUserId() { return userId; }
    public void setUserId(UUID userId) { this.userId = userId; }
    public String getDocumentVersion() { return documentVersion; }
    public void setDocumentVersion(String documentVersion) { this.documentVersion = documentVersion; }
    public String getChannel() { return channel; }
    public void setChannel(String channel) { this.channel = channel; }
    public Instant getAcceptedAt() { return acceptedAt; }
    public void setAcceptedAt(Instant acceptedAt) { this.acceptedAt = acceptedAt; }
}
