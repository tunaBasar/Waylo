package com.waylo.packagebookingservice.domain;

import jakarta.persistence.*;

import java.time.Instant;
import java.util.UUID;

/** CHANGE-DATE-CONTRACT (D138, V52): links the old item of a paid order to the new order that replaces it. */
@Entity
@Table(name = "date_changes")
public class DateChange {

    public enum Status { STARTED, DONE, KEPT, ABANDONED }

    @Id
    private UUID id;
    @Column(name = "customer_id", nullable = false, updatable = false)
    private UUID customerId;
    @Column(name = "old_order_id", nullable = false, updatable = false)
    private UUID oldOrderId;
    @Column(name = "old_item_id", nullable = false, updatable = false)
    private UUID oldItemId;
    @Column(name = "new_order_id", nullable = false, updatable = false)
    private UUID newOrderId;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 12)
    private Status status = Status.STARTED;
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;
    @Version
    @Column(nullable = false)
    private long version;

    protected DateChange() {}

    public DateChange(UUID customerId, UUID oldOrderId, UUID oldItemId, UUID newOrderId, Instant now) {
        this.id = UUID.randomUUID();
        this.customerId = customerId;
        this.oldOrderId = oldOrderId;
        this.oldItemId = oldItemId;
        this.newOrderId = newOrderId;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public void to(Status s, Instant now) {
        this.status = s;
        this.updatedAt = now;
    }

    public UUID getId() { return id; }
    public UUID getCustomerId() { return customerId; }
    public UUID getOldOrderId() { return oldOrderId; }
    public UUID getOldItemId() { return oldItemId; }
    public UUID getNewOrderId() { return newOrderId; }
    public Status getStatus() { return status; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
}
