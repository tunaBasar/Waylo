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

    /** DECISIONS-3112 2.3: ids of paid waiting rentals whose deadline passed (a HELD one waits for its confirm or expiry). */
    @Query("select r.id from Rental r where r.licencePending = true and r.status = 'CONFIRMED' "
            + "and r.licenceDeadlineAt <= :now order by r.licenceDeadlineAt")
    List<UUID> findLicenceOverdue(@Param("now") Instant now);
}
