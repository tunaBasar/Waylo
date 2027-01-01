package com.waylo.busservice.domain;

import jakarta.persistence.*;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * DECISIONS-3112 3.2: a seat the company sold itself. Takes the seat on [fromSeq, toSeq) like a ticket while
 * releasedAt is null. passengerName and note are the company's own optional notes (shown only to the company).
 */
@Entity
@Table(name = "seat_blocks")
public class SeatBlock extends Audited {
    @Id public UUID id;
    @Column(name = "organization_id", nullable = false) public UUID organizationId;
    @Column(name = "trip_id", nullable = false) public UUID tripId;
    @Column(name = "seat_no", nullable = false) public int seatNo;
    @Column(name = "from_seq", nullable = false) public int fromSeq;
    @Column(name = "to_seq", nullable = false) public int toSeq;
    @Enumerated(EnumType.STRING) public Gender gender;
    @Column(name = "passenger_name") public String passengerName;
    public String note;
    @Column(name = "created_by", nullable = false) public UUID createdBy;
    @Column(name = "released_at") public Instant releasedAt;
    @Column(name = "released_by") public UUID releasedBy;
    /** V14 boarding of a company-sold seat, written only by the single statements of TicketRepository. */
    @Column(name = "boarded_at", insertable = false, updatable = false) public Instant boardedAt;
    @Column(name = "no_show_at", insertable = false, updatable = false) public Instant noShowAt;

    /**
     * s3-otobus-firmasi-3: the one rule of Biniş and the passenger list. A company sale carries a passenger name or a gender
     * (DECISIONS-3112 3.2); a block with neither only closes the seat and is no passenger.
     */
    public boolean hasPassenger() { return (passengerName != null && !passengerName.isBlank()) || gender != null; }

    /**
     * The block as an occupying ticket for the seat rules, seat maps and counts (never saved). Gender may be null:
     * the neighbour rule then has nothing to compare.
     */
    public Ticket asOccupyingTicket() {
        Ticket t = new Ticket();
        t.id = id;
        t.tripId = tripId;
        t.seatNo = seatNo;
        t.fromSeq = fromSeq;
        t.toSeq = toSeq;
        t.gender = gender;
        t.status = BookingStatus.CONFIRMED;
        return t;
    }

    public static List<Ticket> asTickets(List<SeatBlock> blocks) {
        return blocks.stream().map(SeatBlock::asOccupyingTicket).toList();
    }
}
