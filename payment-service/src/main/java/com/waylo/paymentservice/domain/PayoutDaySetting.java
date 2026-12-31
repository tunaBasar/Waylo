package com.waylo.paymentservice.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

/** The single row (id 1) of the admin setting "paid within N business days". No row means no value was given. */
@Entity
@Table(name = "payout_day_setting")
public class PayoutDaySetting {

    public static final short ROW_ID = 1;
    public static final int MIN_DAYS = 1;
    public static final int MAX_DAYS = 60;

    @Id
    @Column(name = "id", nullable = false)
    private short id = ROW_ID;

    @Column(name = "business_days", nullable = false)
    private int businessDays;

    @Column(name = "updated_by")
    private UUID updatedBy;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    protected PayoutDaySetting() {}

    public PayoutDaySetting(int businessDays, UUID updatedBy) {
        this.businessDays = businessDays;
        this.updatedBy = updatedBy;
    }

    public short getId() { return id; }
    public int getBusinessDays() { return businessDays; }
    public void setBusinessDays(int businessDays) { this.businessDays = businessDays; }
    public UUID getUpdatedBy() { return updatedBy; }
    public void setUpdatedBy(UUID updatedBy) { this.updatedBy = updatedBy; }
    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}
