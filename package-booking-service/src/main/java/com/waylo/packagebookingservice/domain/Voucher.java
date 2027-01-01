package com.waylo.packagebookingservice.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import org.hibernate.annotations.CreationTimestamp;

import java.time.Instant;
import java.util.UUID;

/** Per-OrderItem redemption voucher. Only the SHA-256 of the secret code is stored. */
@Entity
@Table(name = "vouchers")
public class Voucher {

    @Id
    @Column(name = "id", updatable = false, nullable = false)
    private UUID id;

    @Column(name = "order_item_id", nullable = false, updatable = false, unique = true)
    private UUID orderItemId;

    @Column(name = "code_hash", nullable = false, updatable = false, length = 64)
    private String codeHash;

    /** SHORT-CODE-CONTRACT 1: keyed hash of the 8-sign short code (null until the backfill reached an old voucher). */
    @Column(name = "short_code_hash", length = 64)
    private String shortCodeHash;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 10)
    private VoucherStatus status = VoucherStatus.ACTIVE;

    @Column(name = "valid_from", nullable = false)
    private Instant validFrom;

    @Column(name = "valid_until", nullable = false)
    private Instant validUntil;

    @Column(name = "redeemed_at")
    private Instant redeemedAt;

    @Column(name = "redeemed_by_user_id")
    private UUID redeemedByUserId;

    @Column(name = "checked_out_at")
    private Instant checkedOutAt;

    @Column(name = "checked_out_by_user_id")
    private UUID checkedOutByUserId;

    @Version
    @Column(name = "version", nullable = false)
    private Long version;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    public Voucher() {}

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public UUID getOrderItemId() { return orderItemId; }
    public void setOrderItemId(UUID orderItemId) { this.orderItemId = orderItemId; }
    public String getCodeHash() { return codeHash; }
    public void setCodeHash(String codeHash) { this.codeHash = codeHash; }
    public String getShortCodeHash() { return shortCodeHash; }
    public void setShortCodeHash(String shortCodeHash) { this.shortCodeHash = shortCodeHash; }
    public VoucherStatus getStatus() { return status; }
    public void setStatus(VoucherStatus status) { this.status = status; }
    public Instant getValidFrom() { return validFrom; }
    public void setValidFrom(Instant validFrom) { this.validFrom = validFrom; }
    public Instant getValidUntil() { return validUntil; }
    public void setValidUntil(Instant validUntil) { this.validUntil = validUntil; }
    public Instant getRedeemedAt() { return redeemedAt; }
    public void setRedeemedAt(Instant redeemedAt) { this.redeemedAt = redeemedAt; }
    public UUID getRedeemedByUserId() { return redeemedByUserId; }
    public void setRedeemedByUserId(UUID redeemedByUserId) { this.redeemedByUserId = redeemedByUserId; }
    public Instant getCheckedOutAt() { return checkedOutAt; }
    public void setCheckedOutAt(Instant checkedOutAt) { this.checkedOutAt = checkedOutAt; }
    public UUID getCheckedOutByUserId() { return checkedOutByUserId; }
    public void setCheckedOutByUserId(UUID v) { this.checkedOutByUserId = v; }
    public Long getVersion() { return version; }
    public Instant getCreatedAt() { return createdAt; }
}
