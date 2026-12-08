package com.waylo.paymentservice.repository;

import com.waylo.paymentservice.domain.PayoutProfile;
import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface PayoutProfileRepository extends JpaRepository<PayoutProfile, UUID> {

    Optional<PayoutProfile> findByOrganizationId(UUID organizationId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select p from PayoutProfile p where p.organizationId = :orgId")
    Optional<PayoutProfile> findByOrganizationIdForUpdate(@Param("orgId") UUID organizationId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select p from PayoutProfile p where p.id = :id")
    Optional<PayoutProfile> findByIdForUpdate(@Param("id") UUID id);

    List<PayoutProfile> findByStatusOrderByUpdatedAtAsc(PayoutProfile.Status status, Pageable pageable);
}
