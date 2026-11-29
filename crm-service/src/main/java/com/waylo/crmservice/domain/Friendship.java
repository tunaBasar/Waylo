package com.waylo.crmservice.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

/** One row per unordered pair of customers (unique index on least/greatest id). */
@Entity
@Table(name = "friendships")
public class Friendship {

    public enum Status { PENDING, ACCEPTED, DECLINED }

    @Id
    @Column(name = "id", updatable = false, nullable = false)
    private UUID id;

    @Column(name = "requester_id", nullable = false)
    private UUID requesterId;

    @Column(name = "addressee_id", nullable = false)
    private UUID addresseeId;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 10)
    private Status status = Status.PENDING;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "responded_at")
    private Instant respondedAt;

    public Friendship() {}

    public Friendship(UUID id, UUID requesterId, UUID addresseeId, Instant now) {
        this.id = id;
        this.requesterId = requesterId;
        this.addresseeId = addresseeId;
        this.createdAt = now;
    }

    public UUID getId() { return id; }
    public UUID getRequesterId() { return requesterId; }
    public UUID getAddresseeId() { return addresseeId; }
    public Status getStatus() { return status; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getRespondedAt() { return respondedAt; }

    public UUID otherSide(UUID me) { return requesterId.equals(me) ? addresseeId : requesterId; }

    public void respond(Status s, Instant now) {
        this.status = s;
        this.respondedAt = now;
    }

    /** Re-request after a decline: the caller becomes the requester of a fresh PENDING row. */
    public void reopen(UUID newRequester, UUID newAddressee, Instant now) {
        this.requesterId = newRequester;
        this.addresseeId = newAddressee;
        this.status = Status.PENDING;
        this.createdAt = now;
        this.respondedAt = null;
    }
}
