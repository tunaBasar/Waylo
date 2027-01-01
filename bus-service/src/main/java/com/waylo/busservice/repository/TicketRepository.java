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
    @Query(value = "UPDATE tickets SET boarded_at = :now, boarded_by = :userId, no_show_at = NULL, no_show_by = NULL"
            + " WHERE id = :id AND boarded_at IS NULL"
            + " AND status = 'CONFIRMED'", nativeQuery = true)
    int board(@Param("id") UUID id, @Param("userId") UUID userId, @Param("now") Instant now);

    @org.springframework.data.jpa.repository.Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(value = "UPDATE tickets SET boarded_at = NULL, boarded_by = NULL, no_show_at = NULL, no_show_by = NULL"
            + " WHERE id = :id AND status = 'CONFIRMED'", nativeQuery = true)
    int unboard(@Param("id") UUID id);

    /** V14 "Gelmedi": one statement like board, the first time and person stay, a tick is taken back. */
    @org.springframework.data.jpa.repository.Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(value = "UPDATE tickets SET no_show_at = :now, no_show_by = :userId, boarded_at = NULL, boarded_by = NULL"
            + " WHERE id = :id AND no_show_at IS NULL AND status = 'CONFIRMED'", nativeQuery = true)
    int noShow(@Param("id") UUID id, @Param("userId") UUID userId, @Param("now") Instant now);

    /** V14: the same three writes for a seat the company sold itself (active blocks only). */
    @org.springframework.data.jpa.repository.Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(value = "UPDATE seat_blocks SET boarded_at = :now, boarded_by = :userId, no_show_at = NULL, no_show_by = NULL"
            + " WHERE id = :id AND boarded_at IS NULL AND released_at IS NULL", nativeQuery = true)
    int boardBlock(@Param("id") UUID id, @Param("userId") UUID userId, @Param("now") Instant now);

    @org.springframework.data.jpa.repository.Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(value = "UPDATE seat_blocks SET no_show_at = :now, no_show_by = :userId, boarded_at = NULL, boarded_by = NULL"
            + " WHERE id = :id AND no_show_at IS NULL AND released_at IS NULL", nativeQuery = true)
    int noShowBlock(@Param("id") UUID id, @Param("userId") UUID userId, @Param("now") Instant now);

    @org.springframework.data.jpa.repository.Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(value = "UPDATE seat_blocks SET boarded_at = NULL, boarded_by = NULL, no_show_at = NULL, no_show_by = NULL"
            + " WHERE id = :id AND released_at IS NULL", nativeQuery = true)
    int clearBlock(@Param("id") UUID id);

    @Query("select b from SeatBlock b where b.id = :id and b.releasedAt is null")
    java.util.Optional<com.waylo.busservice.domain.SeatBlock> findActiveBlock(@Param("id") UUID id);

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
