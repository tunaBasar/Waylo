package com.waylo.hotelservice.bulkprice;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/** One bulk price change (D123 4.2). This row is also the single audit entry of the operation. */
@Entity
@Table(name = "bulk_price_operations")
public class BulkPriceOperation {

    @Id
    @Column(name = "id", nullable = false, updatable = false)
    private UUID id;
    @Column(name = "organization_id", nullable = false, updatable = false)
    private UUID organizationId;
    @Column(name = "actor_user_id", nullable = false, updatable = false)
    private UUID actorUserId;
    @Column(name = "action", nullable = false, updatable = false, length = 20)
    private String action;
    @Column(name = "value", nullable = false, updatable = false, precision = 12, scale = 2)
    private BigDecimal value;
    @Column(name = "rounding", nullable = false, updatable = false)
    private int rounding;
    @Column(name = "date_from", nullable = false, updatable = false)
    private LocalDate dateFrom;
    @Column(name = "date_to", nullable = false, updatable = false)
    private LocalDate dateTo;
    /** ISO weekdays 1..7, comma separated. */
    @Column(name = "weekdays", nullable = false, updatable = false, length = 20)
    private String weekdays;
    /** Hotel ids, comma separated. */
    @Column(name = "hotel_ids", nullable = false, updatable = false)
    private String hotelIds;
    @Column(name = "changed_rows", nullable = false, updatable = false)
    private int changedRows;
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;
    @Column(name = "undone_at")
    private Instant undoneAt;
    @Column(name = "undone_by")
    private UUID undoneBy;

    public BulkPriceOperation() {}

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public UUID getOrganizationId() { return organizationId; }
    public void setOrganizationId(UUID organizationId) { this.organizationId = organizationId; }
    public UUID getActorUserId() { return actorUserId; }
    public void setActorUserId(UUID actorUserId) { this.actorUserId = actorUserId; }
    public String getAction() { return action; }
    public void setAction(String action) { this.action = action; }
    public BigDecimal getValue() { return value; }
    public void setValue(BigDecimal value) { this.value = value; }
    public int getRounding() { return rounding; }
    public void setRounding(int rounding) { this.rounding = rounding; }
    public LocalDate getDateFrom() { return dateFrom; }
    public void setDateFrom(LocalDate dateFrom) { this.dateFrom = dateFrom; }
    public LocalDate getDateTo() { return dateTo; }
    public void setDateTo(LocalDate dateTo) { this.dateTo = dateTo; }
    public String getWeekdays() { return weekdays; }
    public void setWeekdays(String weekdays) { this.weekdays = weekdays; }
    public String getHotelIds() { return hotelIds; }
    public void setHotelIds(String hotelIds) { this.hotelIds = hotelIds; }
    public int getChangedRows() { return changedRows; }
    public void setChangedRows(int changedRows) { this.changedRows = changedRows; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
    public Instant getUndoneAt() { return undoneAt; }
    public void setUndoneAt(Instant undoneAt) { this.undoneAt = undoneAt; }
    public UUID getUndoneBy() { return undoneBy; }
    public void setUndoneBy(UUID undoneBy) { this.undoneBy = undoneBy; }
}
