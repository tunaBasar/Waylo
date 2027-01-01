package com.waylo.busservice.repository;

import com.waylo.busservice.domain.Trip;
import com.waylo.busservice.domain.TripStatus;
import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface TripRepository extends JpaRepository<Trip, UUID> {

    List<Trip> findByOrganizationIdOrderByDepartureAtDesc(UUID organizationId);

    /**
     * Partner trip list (one page): the company's trips departing in [from, to), optional status and line (city of the
     * first and of the last stop). Sort and page from the Pageable. Uses idx_trips_org_departure.
     */
    @Query(value = "select t from Trip t where t.organizationId = :orgId and t.departureAt >= :from and t.departureAt < :to"
            + " and (:status is null or t.status = :status)"
            + " and (:fromCity is null or exists (select 1 from TripStop s, Terminal m where s.tripId = t.id and s.seq = 0"
            + " and m.id = s.terminalId and m.city = :fromCity))"
            + " and (:toCity is null or exists (select 1 from TripStop s2, Terminal m2 where s2.tripId = t.id and m2.id = s2.terminalId"
            + " and m2.city = :toCity and s2.seq = (select max(s3.seq) from TripStop s3 where s3.tripId = t.id)))")
    org.springframework.data.domain.Page<Trip> page(@Param("orgId") UUID orgId, @Param("from") Instant from, @Param("to") Instant to,
                                                  @Param("status") TripStatus status, @Param("fromCity") String fromCity,
                                                  @Param("toCity") String toCity, Pageable pageable);

    /** The company's lines (first and last stop city) of the last 90 days and the future, for the list filter. */
    @Query(value = "SELECT DISTINCT f.city, l.city FROM trips t"
            + " JOIN trip_stops fs ON fs.trip_id = t.id AND fs.seq = 0 JOIN terminals f ON f.id = fs.terminal_id"
            + " JOIN trip_stops ls ON ls.trip_id = t.id AND ls.seq = (SELECT max(x.seq) FROM trip_stops x WHERE x.trip_id = t.id)"
            + " JOIN terminals l ON l.id = ls.terminal_id"
            + " WHERE t.organization_id = :orgId AND t.departure_at > :since ORDER BY 1, 2", nativeQuery = true)
    List<Object[]> lines(@Param("orgId") UUID orgId, @Param("since") Instant since);

    /** BUS-BOARDING-CONTRACT 5: the boarding window of one company in the database (idx_trips_org_departure, V13). */
    List<Trip> findByOrganizationIdAndStatusAndDepartureAtBetweenOrderByDepartureAt(UUID organizationId, TripStatus status,
                                                                                   Instant from, Instant to);

    List<Trip> findByStatusAndDepartureAtBetweenOrderByDepartureAt(TripStatus status, Instant from, Instant to);

    boolean existsByBusIdAndStatus(UUID busId, TripStatus status);

    /** SELECT ... FOR UPDATE: all holds on one trip serialize here, so seat checks cannot race. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select t from Trip t where t.id = :id")
    Optional<Trip> lockById(@Param("id") UUID id);

    /** Departures of one trip code in a window, any status (CANCELLED included), for schedule generation. */
    @Query("select t.departureAt from Trip t where t.organizationId = :orgId and t.code = :code"
            + " and t.departureAt between :from and :to")
    List<Instant> findDepartureTimes(@Param("orgId") UUID orgId, @Param("code") String code,
                                     @Param("from") Instant from, @Param("to") Instant to);

    long countByScheduleId(UUID scheduleId);

    @Query("select t.departureAt from Trip t where t.scheduleId = :scheduleId"
            + " and t.status = com.waylo.busservice.domain.TripStatus.PUBLISHED and t.departureAt >= :now"
            + " order by t.departureAt")
    List<Instant> findNextDepartures(@Param("scheduleId") UUID scheduleId, @Param("now") Instant now, Pageable page);
}
