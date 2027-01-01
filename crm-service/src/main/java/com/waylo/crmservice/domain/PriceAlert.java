package com.waylo.crmservice.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/** A customer's price alert for one flight or bus route on one date (SEARCH-DISCOVERY-CONTRACT.md section 18). */
@Entity
@Table(name = "price_alerts")
public class PriceAlert {

    /** HOTEL (D130): origin = city, destination = hotel name or "*", travelDate = check-in. */
    public enum Vertical { FLIGHT, BUS, HOTEL }

    public enum Status { ACTIVE, EXPIRED }

    @Id
    private UUID id;

    @Column(name = "customer_id", nullable = false, updatable = false)
    private UUID customerId;

    @Enumerated(EnumType.STRING)
    @Column(name = "vertical", nullable = false, length = 8, updatable = false)
    private Vertical vertical;

    @Column(name = "origin", nullable = false, length = 64, updatable = false)
    private String origin;

    @Column(name = "destination", nullable = false, length = 200, updatable = false)
    private String destination;

    @Column(name = "origin_key", nullable = false, length = 64, updatable = false)
    private String originKey;

    @Column(name = "destination_key", nullable = false, length = 200, updatable = false)
    private String destinationKey;

    @Column(name = "travel_date", nullable = false, updatable = false)
    private LocalDate travelDate;

    @Column(name = "adults", nullable = false, updatable = false)
    private int adults;

    @Column(name = "currency", length = 3, columnDefinition = "bpchar(3)")
    @JdbcTypeCode(SqlTypes.CHAR)
    private String currency;

    @Column(name = "baseline_price", precision = 12, scale = 2)
    private BigDecimal baselinePrice;

    @Column(name = "last_price", precision = 12, scale = 2)
    private BigDecimal lastPrice;

    @Column(name = "last_notified_price", precision = 12, scale = 2)
    private BigDecimal lastNotifiedPrice;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 12)
    private Status status;

    @Column(name = "last_checked_at")
    private Instant lastCheckedAt;

    /** D130 HOTEL only (V18): one hotel or null for the whole city, the stay and party, the wished total. */
    @Column(name = "hotel_id")
    private UUID hotelId;

    @Column(name = "check_out")
    private LocalDate checkOut;

    @Column(name = "rooms")
    private Integer rooms;

    @Column(name = "children_ages", length = 64)
    private String childrenAges;

    @Column(name = "wished_price", precision = 12, scale = 2)
    private BigDecimal wishedPrice;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    public PriceAlert() {}

    public PriceAlert(UUID customerId, Vertical vertical, String origin, String destination, String originKey,
                      String destinationKey, LocalDate travelDate, int adults, Instant now) {
        this.id = UUID.randomUUID();
        this.customerId = customerId;
        this.vertical = vertical;
        this.origin = origin;
        this.destination = destination;
        this.originKey = originKey;
        this.destinationKey = destinationKey;
        this.travelDate = travelDate;
        this.adults = adults;
        this.status = Status.ACTIVE;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public UUID getId() { return id; }
    public UUID getCustomerId() { return customerId; }
    public Vertical getVertical() { return vertical; }
    public String getOrigin() { return origin; }
    public String getDestination() { return destination; }
    public String getOriginKey() { return originKey; }
    public String getDestinationKey() { return destinationKey; }
    public LocalDate getTravelDate() { return travelDate; }
    public int getAdults() { return adults; }
    public String getCurrency() { return currency; }
    public void setCurrency(String currency) { this.currency = currency; }
    public BigDecimal getBaselinePrice() { return baselinePrice; }
    public void setBaselinePrice(BigDecimal v) { this.baselinePrice = v; }
    public BigDecimal getLastPrice() { return lastPrice; }
    public void setLastPrice(BigDecimal v) { this.lastPrice = v; }
    public BigDecimal getLastNotifiedPrice() { return lastNotifiedPrice; }
    public void setLastNotifiedPrice(BigDecimal v) { this.lastNotifiedPrice = v; }
    public Status getStatus() { return status; }
    public void setStatus(Status status) { this.status = status; }
    public Instant getLastCheckedAt() { return lastCheckedAt; }
    public void setLastCheckedAt(Instant v) { this.lastCheckedAt = v; }
    public UUID getHotelId() { return hotelId; }
    public void setHotelId(UUID v) { this.hotelId = v; }
    public LocalDate getCheckOut() { return checkOut; }
    public void setCheckOut(LocalDate v) { this.checkOut = v; }
    public Integer getRooms() { return rooms; }
    public void setRooms(Integer v) { this.rooms = v; }
    public String getChildrenAges() { return childrenAges; }
    public void setChildrenAges(String v) { this.childrenAges = v; }
    public BigDecimal getWishedPrice() { return wishedPrice; }
    public void setWishedPrice(BigDecimal v) { this.wishedPrice = v; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant v) { this.updatedAt = v; }
}
