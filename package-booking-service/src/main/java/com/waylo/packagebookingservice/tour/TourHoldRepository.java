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

    List<TourHold> findByDepartureIdAndStatusIn(UUID departureId, Collection<TourHold.Status> statuses);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(value = "UPDATE tour_holds SET status = 'CONFIRMED', updated_at = now() WHERE id = :id AND status = 'HELD'",
            nativeQuery = true)
    int confirm(@Param("id") UUID id);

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
}
