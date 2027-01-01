package com.waylo.carrentalservice.repository;

import com.waylo.carrentalservice.domain.Rental;
import com.waylo.carrentalservice.domain.RentalStatus;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface RentalRepository extends JpaRepository<Rental, UUID> {

    Optional<Rental> findByIdempotencyKey(String idempotencyKey);

    /**
     * Partner "Kiralamalar" (one page): the rentals of one phase (RentalReturnService.phase in SQL; cutoff = now minus
     * OVERDUE_AFTER), optional search in the order code, the licence name or the plate (q = lower case LIKE, '' none),
     * optional day on pickup or return. Pickups soonest first, running rentals by return, done ones newest first.
     */
    String PHASE_SQL = "(CASE WHEN r.status = 'CANCELLED' THEN 'CANCELLED'"
            + " WHEN EXISTS (SELECT 1 FROM rental_returns x WHERE x.rental_id = r.id) THEN 'COMPLETED'"
            + " WHEN r.picked_up_at IS NULL THEN 'TO_PICK_UP'"
            + " WHEN r.return_at < :cutoff THEN 'RETURN_PENDING' ELSE 'ON_RENT' END)";
    String PAGE_WHERE = " FROM rentals r WHERE r.organization_id = :orgId AND r.status IN ('CONFIRMED', 'CANCELLED')"
            + " AND " + PHASE_SQL + " = :phase"
            + " AND (:q = '' OR lower(coalesce(r.order_correlation_id, '')) LIKE :q OR lower(coalesce(r.licence_full_name, '')) LIKE :q"
            + " OR EXISTS (SELECT 1 FROM vehicles v WHERE v.id = r.vehicle_id AND lower(v.plate_number) LIKE :q))"
            + " AND (:hasDay = false OR (r.pickup_at >= :dayFrom AND r.pickup_at < :dayTo) OR (r.return_at >= :dayFrom AND r.return_at < :dayTo))";

    @Query(value = "SELECT r.*" + PAGE_WHERE
            + " ORDER BY CASE WHEN :phase = 'TO_PICK_UP' THEN r.pickup_at END ASC,"
            + " CASE WHEN :phase IN ('ON_RENT', 'RETURN_PENDING') THEN r.return_at END ASC, r.return_at DESC, r.id",
            countQuery = "SELECT count(*)" + PAGE_WHERE, nativeQuery = true)
    org.springframework.data.domain.Page<Rental> page(@Param("orgId") UUID orgId, @Param("phase") String phase, @Param("cutoff") Instant cutoff,
                                                    @Param("q") String q, @Param("hasDay") boolean hasDay, @Param("dayFrom") Instant dayFrom,
                                                    @Param("dayTo") Instant dayTo, org.springframework.data.domain.Pageable pageable);

    /** [phase, count] of the company's rentals for the tab numbers, one query. */
    @Query(value = "SELECT " + PHASE_SQL + ", count(*) FROM rentals r WHERE r.organization_id = :orgId"
            + " AND r.status IN ('CONFIRMED', 'CANCELLED') GROUP BY 1", nativeQuery = true)
    List<Object[]> phaseCounts(@Param("orgId") UUID orgId, @Param("cutoff") Instant cutoff);

    /** Lane 2 C: rentals among ids whose return is recorded (here so HoldService keeps its constructor). */
    @Query("select distinct rr.rentalId from RentalReturn rr where rr.rentalId in :ids")
    List<UUID> returnRecordedAmong(@Param("ids") Collection<UUID> ids);

    List<Rental> findByCustomerIdOrderByCreatedAtDesc(UUID customerId);

    List<Rental> findByOrganizationIdAndStatusInOrderByCreatedAtDesc(UUID organizationId, Collection<RentalStatus> statuses);

    /** CONFIRMED and unexpired HELD rentals of the given vehicles. */
    @Query("select r from Rental r where r.vehicleId in :ids and (r.status = 'CONFIRMED' "
            + "or (r.status = 'HELD' and r.holdExpiresAt > :now))")
    List<Rental> findBlocking(@Param("ids") Collection<UUID> vehicleIds, @Param("now") Instant now);

    /** DECISIONS-3112 1.6: picked up rentals whose planned return is before the cutoff (the caller drops recorded ones). */
    @Query("select r from Rental r where r.status = 'CONFIRMED' and r.pickedUpAt is not null and r.returnAt < :cutoff")
    List<Rental> findReturnOverdue(@Param("cutoff") Instant cutoff);

    @Query("select r from Rental r where r.status = 'HELD' and r.holdExpiresAt <= :now")
    List<Rental> findExpiredHolds(@Param("now") Instant now);

    /** DECISIONS-3112 2.2: live rentals of a customer that wait for the licence approval, nearest deadline first. */
    @Query("select r from Rental r where r.customerId = :customerId and r.licencePending = true "
            + "and r.status in ('HELD', 'CONFIRMED') order by r.licenceDeadlineAt")
    List<Rental> findWaitingForLicence(@Param("customerId") UUID customerId);

    /** [customerId, waiting count, nearest deadline] of many customers in one query (the admin licence list). */
    @Query("select r.customerId, count(r), min(r.licenceDeadlineAt) from Rental r where r.customerId in :ids and r.licencePending = true "
            + "and r.status in ('HELD', 'CONFIRMED') group by r.customerId")
    List<Object[]> waitingForLicenceOf(@Param("ids") Collection<UUID> customerIds);

    /** DECISIONS-3112 2.3: ids of paid waiting rentals whose deadline passed (a HELD one waits for its confirm or expiry). */
    @Query("select r.id from Rental r where r.licencePending = true and r.status = 'CONFIRMED' "
            + "and r.licenceDeadlineAt <= :now order by r.licenceDeadlineAt")
    List<UUID> findLicenceOverdue(@Param("now") Instant now);
}
