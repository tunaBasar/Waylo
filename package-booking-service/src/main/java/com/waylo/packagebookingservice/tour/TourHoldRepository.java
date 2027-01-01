package com.waylo.packagebookingservice.tour;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/** Tour holds. Every status change is a conditional update, so a repeat (or a race) changes nothing twice. */
public interface TourHoldRepository extends JpaRepository<TourHold, UUID> {

    Optional<TourHold> findByIdempotencyKey(String key);

    /**
     * DECISIONS-3112 8.2/8.4, order answer: the live departure of each hold in one read (hold id, min_people, state,
     * start_date, confirmed places of the departure). Rows of unknown holds are simply missing.
     */
    @Query(value = "SELECT h.id, d.min_people, d.state, d.start_date,"
            + " (SELECT coalesce(sum(x.places), 0) FROM tour_holds x WHERE x.departure_id = d.id AND x.status = 'CONFIRMED')"
            + " FROM tour_holds h JOIN tour_departures d ON d.id = h.departure_id WHERE h.id IN (:ids)", nativeQuery = true)
    List<Object[]> departureFactsOfHolds(@Param("ids") Collection<UUID> ids);

    List<TourHold> findByDepartureIdAndStatusIn(UUID departureId, Collection<TourHold.Status> statuses);

    /** HELD -> CONFIRMED, only while the departure is not cancelled (a paid hold on a cancelled departure is refunded). */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(value = "UPDATE tour_holds h SET status = 'CONFIRMED', updated_at = now() WHERE h.id = :id AND h.status = 'HELD'"
            + " AND EXISTS (SELECT 1 FROM tour_departures d WHERE d.id = h.departure_id AND d.state <> 'CANCELLED')",
            nativeQuery = true)
    int confirm(@Param("id") UUID id);

    /** HELD -> RELEASED only: never takes a hold a payment has just confirmed. */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(value = "UPDATE tour_holds SET status = 'RELEASED', updated_at = now() WHERE id = :id AND status = 'HELD'",
            nativeQuery = true)
    int releaseHeld(@Param("id") UUID id);

    /** HELD and expired before the cutoff -> RELEASED (the sweep; an extended or confirmed hold stays). */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(value = "UPDATE tour_holds SET status = 'RELEASED', updated_at = now() WHERE id = :id AND status = 'HELD'"
            + " AND expires_at < :cutoff", nativeQuery = true)
    int releaseExpired(@Param("id") UUID id, @Param("cutoff") Instant cutoff);

    /** Paid holds of cancelled departures the refund job still has to refund and whose pause is over. */
    @Query(value = "SELECT h.id FROM tour_holds h JOIN tour_departures d ON d.id = h.departure_id WHERE d.state = 'CANCELLED'"
            + " AND h.status = 'CONFIRMED' AND h.refund_final_error IS NULL AND (h.refund_next_at IS NULL OR h.refund_next_at <= :now)"
            + " ORDER BY h.refund_next_at NULLS FIRST LIMIT :limit", nativeQuery = true)
    List<UUID> findRefundDue(@Param("now") Instant now, @Param("limit") int limit);

    @Query(value = "SELECT count(*) FROM tour_holds WHERE departure_id = :departureId AND status = 'CONFIRMED'"
            + " AND refund_final_error IS NULL", nativeQuery = true)
    long countRefundsRunning(@Param("departureId") UUID departureId);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(value = "UPDATE tour_holds SET refund_attempts = refund_attempts + 1, refund_next_at = :next WHERE id = :id", nativeQuery = true)
    int refundRetryLater(@Param("id") UUID id, @Param("next") Instant next);

    @Query(value = "SELECT refund_attempts FROM tour_holds WHERE id = :id", nativeQuery = true)
    int refundAttempts(@Param("id") UUID id);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(value = "UPDATE tour_holds SET refund_attempts = refund_attempts + 1, refund_final_error = :error WHERE id = :id",
            nativeQuery = true)
    int refundFinal(@Param("id") UUID id, @Param("error") String error);

    /** HELD or CONFIRMED -> RELEASED; 1 means this call gave the places back. */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(value = "UPDATE tour_holds SET status = 'RELEASED', updated_at = now() WHERE id = :id AND status IN ('HELD', 'CONFIRMED')",
            nativeQuery = true)
    int release(@Param("id") UUID id);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(value = "UPDATE tour_holds SET expires_at = :until, updated_at = now() WHERE id = :id AND status = 'HELD' AND expires_at > now()",
            nativeQuery = true)
    int extend(@Param("id") UUID id, @Param("until") Instant until);

    @Query("select h.id from TourHold h where h.status = com.waylo.packagebookingservice.tour.TourHold.Status.HELD"
            + " and h.expiresAt < :cutoff")
    List<UUID> findExpiredHeld(@Param("cutoff") Instant cutoff);

    @Query("select coalesce(sum(h.places), 0) from TourHold h where h.departureId = :departureId"
            + " and h.status = com.waylo.packagebookingservice.tour.TourHold.Status.CONFIRMED")
    long soldPlaces(@Param("departureId") UUID departureId);

    /** D127: confirmed places of many departures in one query, rows of (departureId, places). */
    @Query("select h.departureId, coalesce(sum(h.places), 0) from TourHold h where h.departureId in :ids"
            + " and h.status = com.waylo.packagebookingservice.tour.TourHold.Status.CONFIRMED group by h.departureId")
    List<Object[]> soldPlacesIn(@Param("ids") java.util.Collection<UUID> ids);

    /**
     * KVKK (hog 01.01.2027): holds whose tour ended before the cut day and whose list is not erased yet; a CONFIRMED hold
     * of a CANCELLED departure is still being refunded and waits.
     */
    @Query(value = "SELECT h.id, h.order_id, d.start_date + (t.days - 1) FROM tour_holds h JOIN tour_departures d ON d.id = h.departure_id JOIN tours t ON t.id = d.tour_id"
            + " WHERE d.start_date + (t.days - 1) < :cut AND h.passengers_json NOT LIKE '%\"erased\":true%'"
            + " AND NOT (d.state = 'CANCELLED' AND h.status = 'CONFIRMED') ORDER BY h.id LIMIT 500", nativeQuery = true)
    List<Object[]> findToErase(@Param("cut") java.time.LocalDate cut);

    @Modifying
    @Query(value = "UPDATE tour_holds SET passengers_json = :json, contact_phone = NULL, contact_email = NULL WHERE id = :id", nativeQuery = true)
    int setPassengers(@Param("id") UUID id, @Param("json") String json);
}
