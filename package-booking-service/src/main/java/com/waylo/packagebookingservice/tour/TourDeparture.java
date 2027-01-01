package com.waylo.packagebookingservice.tour;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.UUID;

/**
 * DECISIONS-3112-CONTRACT 8.2: one departure of a tour. {@code taken} (held plus sold places) is only changed by the
 * conditional updates of {@link TourDepartureRepository}, never through this entity, so the capacity guard holds.
 */
@Entity
@Table(name = "tour_departures")
public class TourDeparture {

    public enum State { OPEN, GUARANTEED, CLOSED, CANCELLED }

    @Id public UUID id;
    @Column(name = "tour_id", nullable = false, updatable = false) public UUID tourId;
    @Column(name = "start_date", nullable = false) public LocalDate startDate;
    @Column(name = "start_time", nullable = false) public LocalTime startTime;
    @Column(nullable = false) public int capacity;
    @Column(nullable = false, insertable = false, updatable = false) public int taken;
    @Column(name = "price_adult") public BigDecimal priceAdult;
    @Column(name = "price_child") public BigDecimal priceChild;
    @Column(name = "min_people") public Integer minPeople;
    @Enumerated(EnumType.STRING) @Column(nullable = false) public State state;
    @Column(name = "cancel_reason") public String cancelReason;
    @Column(name = "cancelled_at") public Instant cancelledAt;
    /** DECISIONS-3112 8.4: the agency ran the departure anyway below the minimum ("Yine de yap"). */
    @Column(name = "min_decided_at") public Instant minDecidedAt;
    @Column(name = "min_decided_by") public UUID minDecidedBy;
    @Column(name = "min_reminder_before_at", insertable = false, updatable = false) public Instant minReminderBeforeAt;
    @Column(name = "min_reminder_day_at", insertable = false, updatable = false) public Instant minReminderDayAt;
    @Column(name = "created_at", nullable = false, updatable = false) public Instant createdAt;
    @Column(name = "updated_at", nullable = false) public Instant updatedAt;

    /** Sellable: OPEN or GUARANTEED. */
    public boolean sellable() {
        return state == State.OPEN || state == State.GUARANTEED;
    }

    public int free() {
        return Math.max(0, capacity - taken);
    }
}
