package com.waylo.packagebookingservice.repository;

import com.waylo.packagebookingservice.domain.OrderLegalAcceptance;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface OrderLegalAcceptanceRepository extends JpaRepository<OrderLegalAcceptance, UUID> {

    List<OrderLegalAcceptance> findByOrderIdAndUserIdOrderByAcceptedAtAsc(UUID orderId, UUID userId);

    /** i3: the ticks and unticks after the first acceptance (V44), newest first; empty = never unticked. */
    @org.springframework.data.jpa.repository.Query(nativeQuery = true, value = "SELECT accepted FROM order_legal_acceptance_changes "
            + "WHERE order_id = :orderId AND user_id = :userId AND share_id IS NOT DISTINCT FROM CAST(:shareId AS uuid) "
            + "ORDER BY changed_at DESC, id DESC LIMIT 1")
    List<Boolean> latestChange(@org.springframework.data.repository.query.Param("orderId") UUID orderId,
                               @org.springframework.data.repository.query.Param("userId") UUID userId,
                               @org.springframework.data.repository.query.Param("shareId") UUID shareId);

    @org.springframework.data.jpa.repository.Modifying
    @org.springframework.data.jpa.repository.Query(nativeQuery = true, value = "INSERT INTO order_legal_acceptance_changes "
            + "(id, order_id, share_id, user_id, accepted, channel, changed_at) "
            + "VALUES (:id, :orderId, CAST(:shareId AS uuid), :userId, :accepted, :channel, :at)")
    void recordChange(@org.springframework.data.repository.query.Param("id") UUID id,
                      @org.springframework.data.repository.query.Param("orderId") UUID orderId,
                      @org.springframework.data.repository.query.Param("shareId") UUID shareId,
                      @org.springframework.data.repository.query.Param("userId") UUID userId,
                      @org.springframework.data.repository.query.Param("accepted") boolean accepted,
                      @org.springframework.data.repository.query.Param("channel") String channel,
                      @org.springframework.data.repository.query.Param("at") java.time.Instant at);
}
