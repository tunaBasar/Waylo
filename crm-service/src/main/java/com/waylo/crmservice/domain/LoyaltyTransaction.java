package com.waylo.crmservice.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

/**
 * One loyalty ledger row (LOYALTY-CONTRACT.md section 1). points is the signed effect on the spendable balance:
 * EARN +, HOLD - (moved to held), COMMIT 0 (held consumed), RELEASE + (held back), RETURN +, REVERSAL -, ADJUST +/-.
 */
@Entity
@Table(name = "loyalty_transactions")
public class LoyaltyTransaction {

    public enum Type { EARN, HOLD, COMMIT, RELEASE, RETURN, REVERSAL, ADJUST }

    @Id
    private UUID id;

    @Column(name = "customer_id", nullable = false, updatable = false)
    private UUID customerId;

    @Enumerated(EnumType.STRING)
    @Column(name = "type", nullable = false, length = 12, updatable = false)
    private Type type;

    @Column(name = "points", nullable = false, updatable = false)
    private int points;

    @Column(name = "order_id", updatable = false)
    private UUID orderId;

    @Column(name = "order_item_id", updatable = false)
    private UUID orderItemId;

    @Column(name = "idempotency_key", nullable = false, unique = true, length = 160, updatable = false)
    private String idempotencyKey;

    @Column(name = "note", length = 500, updatable = false)
    private String note;

    @Column(name = "created_by", length = 64, updatable = false)
    private String createdBy;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    protected LoyaltyTransaction() { }

    public LoyaltyTransaction(UUID customerId, Type type, int points, UUID orderId, UUID orderItemId, String idempotencyKey,
                              String note, String createdBy) {
        this.id = UUID.randomUUID();
        this.customerId = customerId;
        this.type = type;
        this.points = points;
        this.orderId = orderId;
        this.orderItemId = orderItemId;
        this.idempotencyKey = idempotencyKey;
        this.note = note;
        this.createdBy = createdBy;
        this.createdAt = Instant.now();
    }

    public UUID getId() { return id; }
    public UUID getCustomerId() { return customerId; }
    public Type getType() { return type; }
    public int getPoints() { return points; }
    public UUID getOrderId() { return orderId; }
    public UUID getOrderItemId() { return orderItemId; }
    public String getIdempotencyKey() { return idempotencyKey; }
    public String getNote() { return note; }
    public String getCreatedBy() { return createdBy; }
    public Instant getCreatedAt() { return createdAt; }
}
