package com.waylo.paymentservice.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

/** D136 4: a note on a reconciliation finding, optionally closing it. Append only (V27 trigger), never touches money. */
@Entity
@Table(name = "reconciliation_notes")
public class ReconciliationNote {

    @Id
    @Column(name = "id", updatable = false, nullable = false)
    private UUID id;

    @Column(name = "reconciliation_id", nullable = false, updatable = false)
    private UUID reconciliationId;

    @Column(name = "author_id", nullable = false, updatable = false)
    private UUID authorId;

    @Column(name = "author_name", length = 200, updatable = false)
    private String authorName;

    @Column(name = "note", nullable = false, length = 1000, updatable = false)
    private String note;

    @Column(name = "closes", nullable = false, updatable = false)
    private boolean closes;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    protected ReconciliationNote() {}

    public ReconciliationNote(UUID reconciliationId, UUID authorId, String authorName, String note, boolean closes, Instant createdAt) {
        this.id = UUID.randomUUID();
        this.reconciliationId = reconciliationId;
        this.authorId = authorId;
        this.authorName = authorName;
        this.note = note;
        this.closes = closes;
        this.createdAt = createdAt;
    }

    public UUID getId() { return id; }
    public UUID getReconciliationId() { return reconciliationId; }
    public UUID getAuthorId() { return authorId; }
    public String getAuthorName() { return authorName; }
    public String getNote() { return note; }
    public boolean isCloses() { return closes; }
    public Instant getCreatedAt() { return createdAt; }
}
