package com.waylo.paymentservice.repository;

import com.waylo.paymentservice.domain.CheckoutSession;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface CheckoutSessionRepository extends JpaRepository<CheckoutSession, UUID> {

    Optional<CheckoutSession> findByProviderToken(String providerToken);

    /** Id only (no managed entity): the completion locks the intent first, then the session. */
    @Query("select s.id from CheckoutSession s where s.providerToken = :token")
    Optional<UUID> findIdByProviderToken(@Param("token") String token);

    @Query("select s.intentId from CheckoutSession s where s.id = :id")
    Optional<UUID> findIntentIdById(@Param("id") UUID id);

    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @Query("select s from CheckoutSession s where s.id = :id")
    Optional<CheckoutSession> findByIdForUpdate(@Param("id") UUID id);

    List<CheckoutSession> findByIntentIdAndStatus(UUID intentId, CheckoutSession.Status status);

    List<CheckoutSession> findByIntentIdOrderByCreatedAtDesc(UUID intentId);

    /** 3.4: OPEN sessions created before the cutoff (the customer may have closed the browser after paying). */
    @Query("select s.id from CheckoutSession s where s.status = com.waylo.paymentservice.domain.CheckoutSession.Status.OPEN "
            + "and s.createdAt < :cutoff order by s.createdAt")
    List<UUID> findOpenBefore(@Param("cutoff") Instant cutoff, Pageable page);
}
