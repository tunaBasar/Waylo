package com.waylo.packagebookingservice.tour;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/**
 * Departures. The capacity guard is {@link #TAKE}: one conditional UPDATE that only succeeds while the departure is
 * sellable and the places fit. PostgreSQL re-checks the WHERE clause on the locked row, so two buyers of the last place
 * serialize on the row and exactly one gets 1 updated row (TourCapacityRaceIntegrationTest).
 */
public interface TourDepartureRepository extends JpaRepository<TourDeparture, UUID> {

    String TAKE = "UPDATE tour_departures SET taken = taken + :n, updated_at = now()"
            + " WHERE id = :id AND state IN ('OPEN', 'GUARANTEED') AND taken + :n <= capacity"
            // DECISIONS-3112 8.4: after the decision day an OPEN departure with a minimum waits for the agency
            + " AND NOT (state = 'OPEN' AND min_people IS NOT NULL"
            + " AND start_date - " + TourRules.MIN_DECISION_DAYS + " < (now() AT TIME ZONE 'Europe/Istanbul')::date)";

    String GIVE_BACK = "UPDATE tour_departures SET taken = GREATEST(taken - :n, 0), updated_at = now() WHERE id = :id";

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(value = TAKE, nativeQuery = true)
    int take(@Param("id") UUID id, @Param("n") int places);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(value = GIVE_BACK, nativeQuery = true)
    int giveBack(@Param("id") UUID id, @Param("n") int places);

    /**
     * OPEN -> GUARANTEED once the confirmed places reach the minimum. One statement: an agency cancel or a stop of sales
     * committed in between is never overwritten (TourDepartureStateRaceIntegrationTest).
     */
    String GUARANTEE = "UPDATE tour_departures d SET state = 'GUARANTEED', updated_at = now() WHERE d.id = :id AND d.state = 'OPEN'"
            + " AND d.min_people IS NOT NULL AND (SELECT coalesce(sum(h.places), 0) FROM tour_holds h"
            + " WHERE h.departure_id = d.id AND h.status = 'CONFIRMED') >= d.min_people";

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(value = GUARANTEE, nativeQuery = true)
    int guarantee(@Param("id") UUID id);

    /** Row lock for the agency's changes (edit, state, cancel), so they meet {@link #GUARANTEE} and the holds in order. */
    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @Query("select d from TourDeparture d where d.id = :id")
    java.util.Optional<TourDeparture> lockById(@Param("id") UUID id);

    List<TourDeparture> findByTourIdOrderByStartDateAscStartTimeAsc(UUID tourId);

    @Query("select d from TourDeparture d where d.tourId = :tourId and d.startDate >= :from"
            + " and d.state in (com.waylo.packagebookingservice.tour.TourDeparture.State.OPEN,"
            + " com.waylo.packagebookingservice.tour.TourDeparture.State.GUARANTEED)"
            + " order by d.startDate, d.startTime")
    List<TourDeparture> findSellable(@Param("tourId") UUID tourId, @Param("from") LocalDate from);

    /** D127: the sellable departures of many tours in one query (the public list), by tour and start. */
    @Query("select d from TourDeparture d where d.tourId in :tourIds and d.startDate >= :from"
            + " and d.state in (com.waylo.packagebookingservice.tour.TourDeparture.State.OPEN,"
            + " com.waylo.packagebookingservice.tour.TourDeparture.State.GUARANTEED)"
            + " order by d.tourId, d.startDate, d.startTime")
    List<TourDeparture> findSellableIn(@Param("tourIds") java.util.Collection<UUID> tourIds, @Param("from") LocalDate from);

    /** OPEN departures with a minimum that start on or after :from and whose decision day is on or before :until. */
    @Query("select d from TourDeparture d where d.state = com.waylo.packagebookingservice.tour.TourDeparture.State.OPEN"
            + " and d.minPeople is not null and d.startDate >= :from and d.startDate <= :until order by d.startDate, d.startTime")
    List<TourDeparture> findOpenWithMinimum(@Param("from") LocalDate from, @Param("until") LocalDate until);

    /** Marks a reminder as sent once: 1 for the first caller, 0 when it was sent already or the departure is no longer OPEN. */
    @Modifying
    @Query(value = "UPDATE tour_departures SET min_reminder_before_at = now() WHERE id = :id AND state = 'OPEN'"
            + " AND min_reminder_before_at IS NULL", nativeQuery = true)
    int markReminderBefore(@Param("id") UUID id);

    @Modifying
    @Query(value = "UPDATE tour_departures SET min_reminder_day_at = now() WHERE id = :id AND state = 'OPEN'"
            + " AND min_reminder_day_at IS NULL", nativeQuery = true)
    int markReminderDay(@Param("id") UUID id);
}
