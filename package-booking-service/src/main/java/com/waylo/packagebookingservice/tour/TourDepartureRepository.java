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
            + " WHERE id = :id AND state IN ('OPEN', 'GUARANTEED') AND taken + :n <= capacity";

    String GIVE_BACK = "UPDATE tour_departures SET taken = GREATEST(taken - :n, 0), updated_at = now() WHERE id = :id";

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(value = TAKE, nativeQuery = true)
    int take(@Param("id") UUID id, @Param("n") int places);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(value = GIVE_BACK, nativeQuery = true)
    int giveBack(@Param("id") UUID id, @Param("n") int places);

    List<TourDeparture> findByTourIdOrderByStartDateAscStartTimeAsc(UUID tourId);

    @Query("select d from TourDeparture d where d.tourId = :tourId and d.startDate >= :from"
            + " and d.state in (com.waylo.packagebookingservice.tour.TourDeparture.State.OPEN,"
            + " com.waylo.packagebookingservice.tour.TourDeparture.State.GUARANTEED)"
            + " order by d.startDate, d.startTime")
    List<TourDeparture> findSellable(@Param("tourId") UUID tourId, @Param("from") LocalDate from);
}
