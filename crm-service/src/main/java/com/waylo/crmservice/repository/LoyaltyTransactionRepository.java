package com.waylo.crmservice.repository;

import com.waylo.crmservice.domain.LoyaltyTransaction;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface LoyaltyTransactionRepository extends JpaRepository<LoyaltyTransaction, UUID> {
    Optional<LoyaltyTransaction> findByIdempotencyKey(String idempotencyKey);
    List<LoyaltyTransaction> findByOrderIdOrderByCreatedAtAsc(UUID orderId);
    Page<LoyaltyTransaction> findByCustomerIdOrderByCreatedAtDesc(UUID customerId, Pageable pageable);

    /** HOLD rows older than the cutoff whose order has neither a COMMIT nor a RELEASE row. */
    @org.springframework.data.jpa.repository.Query("SELECT h FROM LoyaltyTransaction h WHERE h.type = com.waylo.crmservice.domain.LoyaltyTransaction.Type.HOLD "
            + "AND h.createdAt < :cutoff AND NOT EXISTS (SELECT t FROM LoyaltyTransaction t WHERE t.orderId = h.orderId "
            + "AND t.type IN (com.waylo.crmservice.domain.LoyaltyTransaction.Type.COMMIT, com.waylo.crmservice.domain.LoyaltyTransaction.Type.RELEASE))")
    List<LoyaltyTransaction> findStaleHolds(@org.springframework.data.repository.query.Param("cutoff") java.time.Instant cutoff);
}
