package com.waylo.busservice.repository;

import com.waylo.busservice.domain.Ticket;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.UUID;

public interface TicketRepository extends JpaRepository<Ticket, UUID> {

    List<Ticket> findByBookingId(UUID bookingId);

    List<Ticket> findByBookingIdIn(Collection<UUID> bookingIds);

    /**
     * BUS-BOARDING-CONTRACT 3: one statement, so two conductors ticking at once end with one tick and the first time and
     * person stay. 0 when already ticked or not a sold ticket.
     */
    @org.springframework.data.jpa.repository.Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(value = "UPDATE tickets SET boarded_at = :now, boarded_by = :userId WHERE id = :id AND boarded_at IS NULL"
            + " AND status = 'CONFIRMED'", nativeQuery = true)
    int board(@Param("id") UUID id, @Param("userId") UUID userId, @Param("now") Instant now);

    @org.springframework.data.jpa.repository.Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(value = "UPDATE tickets SET boarded_at = NULL, boarded_by = NULL WHERE id = :id AND status = 'CONFIRMED'", nativeQuery = true)
    int unboard(@Param("id") UUID id);

    /** CONFIRMED and unexpired HELD tickets of the trip. */
    @Query("select t from Ticket t where t.tripId = :tripId and (t.status = 'CONFIRMED' "
            + "or (t.status = 'HELD' and t.holdExpiresAt > :now))")
    List<Ticket> findBlocking(@Param("tripId") UUID tripId, @Param("now") Instant now);

    @Query("select t from Ticket t where t.tripId in :tripIds and (t.status = 'CONFIRMED' "
            + "or (t.status = 'HELD' and t.holdExpiresAt > :now))")
    List<Ticket> findBlockingForTrips(@Param("tripIds") Collection<UUID> tripIds, @Param("now") Instant now);

    /** DECISIONS-3112 3.2: active seats the company sold itself; they occupy like tickets (SeatBlock.asTickets). */
    @Query("select b from SeatBlock b where b.tripId = :tripId and b.releasedAt is null")
    List<com.waylo.busservice.domain.SeatBlock> findActiveBlocks(@Param("tripId") UUID tripId);

    @Query("select b from SeatBlock b where b.tripId in :tripIds and b.releasedAt is null")
    List<com.waylo.busservice.domain.SeatBlock> findActiveBlocksForTrips(@Param("tripIds") Collection<UUID> tripIds);
}
