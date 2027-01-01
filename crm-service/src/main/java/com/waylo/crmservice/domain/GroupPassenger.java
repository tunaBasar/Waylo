package com.waylo.crmservice.domain;

import jakarta.persistence.*;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/** DECISIONS-3112-CONTRACT 7.4 one passenger of a group list, encrypted as a whole (PassengerCrypto). */
@Entity
@Table(name = "group_passengers")
public class GroupPassenger {

    @Id
    private UUID id;
    @Column(name = "request_id", nullable = false, updatable = false)
    private UUID requestId;
    @Column(nullable = false)
    private int position;
    @Column(name = "payload_enc", nullable = false, columnDefinition = "TEXT")
    private String payloadEnc;
    @Column(name = "delete_after", nullable = false)
    private LocalDate deleteAfter;
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    protected GroupPassenger() {}

    public GroupPassenger(UUID requestId, int position, String payloadEnc, LocalDate deleteAfter, Instant now) {
        this.id = UUID.randomUUID();
        this.requestId = requestId;
        this.position = position;
        this.payloadEnc = payloadEnc;
        this.deleteAfter = deleteAfter;
        this.createdAt = now;
    }

    public UUID getId() { return id; }
    public UUID getRequestId() { return requestId; }
    public int getPosition() { return position; }
    public String getPayloadEnc() { return payloadEnc; }
    public LocalDate getDeleteAfter() { return deleteAfter; }

    /** D151 one changed line (room or renumbering after a removal); the erase date stays the one of the list. */
    public void setPayloadEnc(String payloadEnc) { this.payloadEnc = payloadEnc; }
    public void setPosition(int position) { this.position = position; }
}
