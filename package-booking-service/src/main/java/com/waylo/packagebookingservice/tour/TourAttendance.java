package com.waylo.packagebookingservice.tour;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

/** D147: "Geldi" (ARRIVED) or "Gelmedi" (NO_SHOW) of one tour participant (hold + passenger index). Information only. */
@Entity
@Table(name = "tour_attendance")
public class TourAttendance {
    public enum State { ARRIVED, NO_SHOW }

    @Id public UUID id;
    @Column(name = "hold_id", nullable = false) public UUID holdId;
    @Column(name = "passenger_index", nullable = false) public int passengerIndex;
    @Column(name = "organization_id", nullable = false) public UUID organizationId;
    @jakarta.persistence.Enumerated(jakarta.persistence.EnumType.STRING) @Column(nullable = false) public State state;
    @Column(name = "marked_by", nullable = false) public UUID markedBy;
    @Column(name = "marked_at", nullable = false) public Instant markedAt;
}
