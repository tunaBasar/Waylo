package com.waylo.crmservice.repository;

import com.waylo.crmservice.domain.PriceAlert;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface PriceAlertRepository extends JpaRepository<PriceAlert, UUID> {

    Optional<PriceAlert> findByCustomerIdAndVerticalAndOriginKeyAndDestinationKeyAndTravelDateAndAdults(
            UUID customerId, PriceAlert.Vertical vertical, String originKey, String destinationKey,
            LocalDate travelDate, int adults);

    long countByCustomerIdAndStatus(UUID customerId, PriceAlert.Status status);

    List<PriceAlert> findByCustomerId(UUID customerId);

    long deleteByIdAndCustomerId(UUID id, UUID customerId);

    /** The checking job's batch: ACTIVE alerts, never checked first, then the oldest check. */
    @Query("SELECT a FROM PriceAlert a WHERE a.status = :status ORDER BY a.lastCheckedAt ASC NULLS FIRST, a.createdAt ASC")
    List<PriceAlert> findDue(@Param("status") PriceAlert.Status status, Pageable page);

    /** D144 2: everything of a closed account (USER_DELETED), in one statement; idempotent. */
    @org.springframework.data.jpa.repository.Modifying
    @org.springframework.data.jpa.repository.Query("delete from PriceAlert x where x.customerId = :customerId")
    int deleteAllOfCustomer(@org.springframework.data.repository.query.Param("customerId") java.util.UUID customerId);
}
