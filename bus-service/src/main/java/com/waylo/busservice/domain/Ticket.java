package com.waylo.busservice.domain;

import jakarta.persistence.*;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

/** One seat on one segment. Active (blocking) while HELD and unexpired, or CONFIRMED. */
@Entity
@Table(name = "tickets")
public class Ticket extends Audited {
    @Id public UUID id;
    @Column(name = "booking_id", nullable = false) public UUID bookingId;
    @Column(name = "trip_id", nullable = false) public UUID tripId;
    @Column(name = "seat_no", nullable = false) public int seatNo;
    @Column(name = "from_seq", nullable = false) public int fromSeq;
    @Column(name = "to_seq", nullable = false) public int toSeq;
    @Column(name = "passenger_name", nullable = false) public String passengerName;
    @Enumerated(EnumType.STRING) @Column(nullable = false) public Gender gender;
    @Column(name = "identity_number") public String identityNumber;
    @Column(name = "identity_type") public String identityType;
    @Column(name = "nationality") public String nationality;
    /** "Engelli yolcu" flag (BUS-COMPLIANCE section 3), for the carrier's U-ETDS list. */
    @Column(nullable = false) public boolean disabled;
    /** DECISIONS-3112 3.1. Null on tickets sold before the rule; guardian only for a passenger under 18 on departure. */
    @Column(name = "birth_date") public java.time.LocalDate birthDate;
    @Column(name = "guardian_name") public String guardianName;
    @Column(name = "guardian_phone") public String guardianPhone;
    @Column(nullable = false) public BigDecimal price;
    @Enumerated(EnumType.STRING) @Column(nullable = false) public BookingStatus status;
    @Column(name = "hold_expires_at", nullable = false) public Instant holdExpiresAt;
    /** BUS-BOARDING-CONTRACT 3: written only by the single UPDATE statements of TicketRepository, information only. */
    @Column(name = "boarded_at", insertable = false, updatable = false) public Instant boardedAt;
    @Column(name = "boarded_by", insertable = false, updatable = false) public UUID boardedBy;
    /** V14 "Gelmedi", written like boarded_at only by TicketRepository; never read by money, refunds or the NO_SHOW job. */
    @Column(name = "no_show_at", insertable = false, updatable = false) public Instant noShowAt;
}
