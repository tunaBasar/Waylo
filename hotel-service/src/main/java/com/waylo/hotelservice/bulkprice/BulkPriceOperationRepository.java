package com.waylo.hotelservice.bulkprice;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface BulkPriceOperationRepository extends JpaRepository<BulkPriceOperation, UUID> {

    List<BulkPriceOperation> findTop20ByOrganizationIdOrderByCreatedAtDesc(UUID organizationId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT o FROM BulkPriceOperation o WHERE o.id = :id AND o.organizationId = :org")
    Optional<BulkPriceOperation> lock(@Param("id") UUID id, @Param("org") UUID organizationId);
}
