package com.waylo.packagebookingservice.repository;

import com.waylo.packagebookingservice.domain.OrderItem;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

/** DECISIONS-3112 1.4: CAR items between pickup and the release that the return record opens. */
public interface CarReturnItemRepository extends JpaRepository<OrderItem, UUID> {

    @Query("""
            select i from OrderItem i where i.vertical = com.waylo.packagebookingservice.domain.OrderItemVertical.CAR
              and i.fulfillmentRef = :rentalId""")
    List<OrderItem> findCarByRental(@Param("rentalId") UUID rentalId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select i from OrderItem i where i.id = :id")
    Optional<OrderItem> findByIdForUpdate(@Param("id") UUID id);

    /** Recorded returns of items picked up under the new rule whose escrow is not released yet (retried until it works). */
    @Query("""
            select i.id from OrderItem i where i.vertical = com.waylo.packagebookingservice.domain.OrderItemVertical.CAR
              and i.pickedUpAt is not null and i.returnRecordedAt is not null and i.returnReleasedAt is null
              and i.returnReleaseBlocked is null and i.cancelOutcome is null order by i.returnRecordedAt""")
    List<UUID> findReleaseDue();

    @Query("""
            select i from OrderItem i where i.vertical = com.waylo.packagebookingservice.domain.OrderItemVertical.CAR
              and i.supplierOrganizationId = :orgId and i.pickedUpAt is not null""")
    List<OrderItem> findPickedUpForSupplier(@Param("orgId") UUID orgId);

    /** s2-3: car items that may have been handed over in car-rental-service without the order knowing (reconcile job). */
    @Query("""
            select i from OrderItem i where i.vertical = com.waylo.packagebookingservice.domain.OrderItemVertical.CAR
              and i.fulfillmentRef is not null and i.pickedUpAt is null and i.cancelOutcome is null
              and i.pickupAt between :from and :to order by i.pickupAt""")
    List<OrderItem> findNotPickedUpBetween(@Param("from") java.time.LocalDateTime from, @Param("to") java.time.LocalDateTime to);
}
