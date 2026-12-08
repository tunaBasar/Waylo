package com.waylo.flightseatinventoryservice.repository;

import com.waylo.flightseatinventoryservice.domain.SupplierHold;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface SupplierHoldRepository extends JpaRepository<SupplierHold, UUID> {

    Optional<SupplierHold> findByIdempotencyKey(String idempotencyKey);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select h from SupplierHold h where h.id = :id")
    Optional<SupplierHold> findByIdForUpdate(@Param("id") UUID id);

    List<SupplierHold> findByStatusAndHoldExpiresAtBefore(SupplierHold.Status status, Instant before);

    List<SupplierHold> findByStatus(SupplierHold.Status status);

    /** Late ticketing outcomes package-booking was not told yet. */
    List<SupplierHold> findByTicketingNotifiedFalse();

    /** Holds whose supplier balance credit back failed; retried by the ticketing job. */
    List<SupplierHold> findBySupplierCreditPendingTrue();

    /** Admin list (fox D98): late paid tickets (warned) and holds that need a manual Duffel check. */
    List<SupplierHold> findByTicketingLateWarnedAtNotNullAndStatusInOrderByTicketingStartedAtAsc(
            java.util.Collection<SupplierHold.Status> statuses);
}
