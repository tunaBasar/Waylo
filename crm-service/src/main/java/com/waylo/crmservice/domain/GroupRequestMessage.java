package com.waylo.crmservice.domain;

import jakarta.persistence.*;

import java.time.Instant;
import java.util.UUID;

/**
 * COMPANY-CUSTOMERS-CONTRACT 1.4: one message on a group request. Customer: QUESTION ("Soru sor"), CHANGE ("Değişiklik
 * iste") or ANSWER (to a question of operations). Operations: ANSWER or OPS_QUESTION ("Teyit istenen"). Never edited.
 */
@Entity
@Table(name = "group_request_messages")
public class GroupRequestMessage {

    public enum Role { CUSTOMER, OPERATIONS }
    public enum Kind { QUESTION, CHANGE, ANSWER, OPS_QUESTION }

    @Id
    private UUID id;
    @Column(name = "request_id", nullable = false, updatable = false)
    private UUID requestId;
    @Column(name = "offer_id", updatable = false)
    private UUID offerId;
    @Enumerated(EnumType.STRING)
    @Column(name = "author_role", nullable = false, length = 10, updatable = false)
    private Role authorRole;
    @Column(name = "author_user_id", nullable = false, updatable = false)
    private UUID authorUserId;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 12, updatable = false)
    private Kind kind;
    @Column(nullable = false, length = 2000, updatable = false)
    private String body;
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    protected GroupRequestMessage() {}

    public GroupRequestMessage(UUID requestId, UUID offerId, Role role, UUID authorUserId, Kind kind, String body, Instant now) {
        this.id = UUID.randomUUID();
        this.requestId = requestId;
        this.offerId = offerId;
        this.authorRole = role;
        this.authorUserId = authorUserId;
        this.kind = kind;
        this.body = body;
        this.createdAt = now;
    }

    public UUID getId() { return id; }
    public UUID getRequestId() { return requestId; }
    public UUID getOfferId() { return offerId; }
    public Role getAuthorRole() { return authorRole; }
    public UUID getAuthorUserId() { return authorUserId; }
    public Kind getKind() { return kind; }
    public String getBody() { return body; }
    public Instant getCreatedAt() { return createdAt; }
}
