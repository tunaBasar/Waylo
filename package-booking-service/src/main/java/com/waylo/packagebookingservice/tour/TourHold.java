package com.waylo.packagebookingservice.tour;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

/**
 * DECISIONS-3112-CONTRACT 8.3: places of one party on one departure. HELD until paid (CONFIRMED) or given back
 * (RELEASED: expired, cancelled, refunded). The places leave {@code tour_departures.taken} exactly once, on the
 * HELD/CONFIRMED -> RELEASED change, which is itself a conditional update.
 */
@Entity
@Table(name = "tour_holds")
public class TourHold {

    public enum Status { HELD, CONFIRMED, RELEASED }

    @Id public UUID id;
    @Column(name = "departure_id", nullable = false, updatable = false) public UUID departureId;
    @Column(name = "tour_id", nullable = false, updatable = false) public UUID tourId;
    @Column(name = "organization_id", nullable = false, updatable = false) public UUID organizationId;
    @Column(name = "order_id", nullable = false, updatable = false) public UUID orderId;
    @Column(name = "customer_id", nullable = false, updatable = false) public UUID customerId;
    @Column(name = "idempotency_key", nullable = false, updatable = false) public String idempotencyKey;
    @Column(nullable = false) public int places;
    @Column(nullable = false) public int adults;
    @Column(nullable = false) public int children;
    @Column(name = "single_rooms", nullable = false) public int singleRooms;
    @Column(name = "total_amount", nullable = false) public BigDecimal totalAmount;
    @Column(nullable = false, columnDefinition = "bpchar(3)") public String currency;
    @Column(name = "passengers_json", nullable = false) public String passengersJson;
    @Column(name = "contact_phone") public String contactPhone;
    @Column(name = "contact_email") public String contactEmail;
    @Enumerated(EnumType.STRING) @Column(nullable = false, insertable = true, updatable = false) public Status status;
    @Column(name = "expires_at", nullable = false) public Instant expiresAt;
    @Column(name = "created_at", nullable = false, updatable = false) public Instant createdAt;
    @Column(name = "updated_at", nullable = false) public Instant updatedAt;
}
