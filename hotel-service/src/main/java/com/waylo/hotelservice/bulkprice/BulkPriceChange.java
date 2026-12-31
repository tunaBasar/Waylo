package com.waylo.hotelservice.bulkprice;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

/** Old and new value of one daily_rates row changed by a bulk operation; version_after detects later changes. */
@Entity
@Table(name = "bulk_price_changes")
public class BulkPriceChange {

    @Id
    @Column(name = "id", nullable = false, updatable = false)
    private UUID id;
    @Column(name = "operation_id", nullable = false, updatable = false)
    private UUID operationId;
    @Column(name = "hotel_id", nullable = false, updatable = false)
    private UUID hotelId;
    @Column(name = "daily_rate_id", nullable = false, updatable = false)
    private UUID dailyRateId;
    @Column(name = "room_type_id", nullable = false, updatable = false)
    private UUID roomTypeId;
    @Column(name = "rate_plan_id", nullable = false, updatable = false)
    private UUID ratePlanId;
    @Column(name = "stay_date", nullable = false, updatable = false)
    private LocalDate stayDate;
    @Column(name = "occupancy", nullable = false, updatable = false)
    private int occupancy;
    @Column(name = "old_amount", nullable = false, updatable = false, precision = 12, scale = 2)
    private BigDecimal oldAmount;
    @Column(name = "new_amount", nullable = false, updatable = false, precision = 12, scale = 2)
    private BigDecimal newAmount;
    @Column(name = "old_source", nullable = false, updatable = false, length = 10)
    private String oldSource;
    @Column(name = "version_after", nullable = false, updatable = false)
    private long versionAfter;

    public BulkPriceChange() {}

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public UUID getOperationId() { return operationId; }
    public void setOperationId(UUID operationId) { this.operationId = operationId; }
    public UUID getHotelId() { return hotelId; }
    public void setHotelId(UUID hotelId) { this.hotelId = hotelId; }
    public UUID getDailyRateId() { return dailyRateId; }
    public void setDailyRateId(UUID dailyRateId) { this.dailyRateId = dailyRateId; }
    public UUID getRoomTypeId() { return roomTypeId; }
    public void setRoomTypeId(UUID roomTypeId) { this.roomTypeId = roomTypeId; }
    public UUID getRatePlanId() { return ratePlanId; }
    public void setRatePlanId(UUID ratePlanId) { this.ratePlanId = ratePlanId; }
    public LocalDate getStayDate() { return stayDate; }
    public void setStayDate(LocalDate stayDate) { this.stayDate = stayDate; }
    public int getOccupancy() { return occupancy; }
    public void setOccupancy(int occupancy) { this.occupancy = occupancy; }
    public BigDecimal getOldAmount() { return oldAmount; }
    public void setOldAmount(BigDecimal oldAmount) { this.oldAmount = oldAmount; }
    public BigDecimal getNewAmount() { return newAmount; }
    public void setNewAmount(BigDecimal newAmount) { this.newAmount = newAmount; }
    public String getOldSource() { return oldSource; }
    public void setOldSource(String oldSource) { this.oldSource = oldSource; }
    public long getVersionAfter() { return versionAfter; }
    public void setVersionAfter(long versionAfter) { this.versionAfter = versionAfter; }
}
