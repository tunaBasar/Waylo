package com.waylo.paymentservice.repository;

import com.waylo.paymentservice.domain.PaymentIntent;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Optional;
import java.util.UUID;

public interface PaymentIntentRepository extends JpaRepository<PaymentIntent, UUID> {

    /** The single-payer intent of the order (share intents of a split order are excluded). */
    @Query("select p from PaymentIntent p where p.orderId = :orderId and p.shareId is null")
    Optional<PaymentIntent> findByOrderId(@Param("orderId") UUID orderId);

    /** Split bill: every share intent of the order (any payer, any status). */
    java.util.List<PaymentIntent> findByOrderIdAndShareIdIsNotNull(UUID orderId);

    /** Split bill: the intents of one share (one per payer). */
    java.util.List<PaymentIntent> findByShareId(UUID shareId);

    /** PERSONA-FIXES-CONTRACT 10.2: every intent of an order (single payer and split shares), oldest first. */
    java.util.List<PaymentIntent> findByOrderIdOrderByCreatedAtAsc(UUID orderId);

    /** PERSONA-FIXES-CONTRACT 10.2: full order ids starting with the 8 character code the screens show (at most 5). */
    @Query(value = "select distinct cast(order_id as varchar) from payment_intents where cast(order_id as varchar) like :prefix limit 5",
            nativeQuery = true)
    java.util.List<String> findOrderIdsByPrefix(@Param("prefix") String prefix);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select p from PaymentIntent p where p.id = :id")
    Optional<PaymentIntent> findByIdForUpdate(@Param("id") UUID id);

    /** IYZICO-CONTRACT.md 5: PROCESSING intents (provider fraud review) for the admin reconciliation view. */
    java.util.List<PaymentIntent> findByStatusOrderByUpdatedAtAsc(com.waylo.paymentservice.domain.PaymentIntentStatus status);

    /**
     * RM-27: AUTHORIZED intents (the provider holds the money) older than the cutoff that have no escrow item and were not
     * already sent to manual review. Oldest first.
     */
    @Query("select p.id from PaymentIntent p where p.status = com.waylo.paymentservice.domain.PaymentIntentStatus.AUTHORIZED "
            + "and p.providerPaymentId is not null and p.updatedAt < :cutoff and p.shareId is null "
            + "and not exists (select 1 from EscrowItem e where e.paymentIntentId = p.id) "
            + "and not exists (select 1 from PaymentReconciliation r where r.paymentIntentId = p.id "
            + "and r.status = com.waylo.paymentservice.domain.ReconciliationStatus.MANUAL_REVIEW) "
            + "order by p.updatedAt")
    java.util.List<UUID> findAuthorizedWithoutEscrow(@Param("cutoff") java.time.Instant cutoff,
                                                     org.springframework.data.domain.Pageable pageable);

    /**
     * Split bill: AUTHORIZED share intents older than the cutoff whose order has no escrow yet (escrow of a split order is
     * funded once every share is captured) and that were not sent to manual review. Oldest first.
     */
    @Query("select p.id from PaymentIntent p where p.status = com.waylo.paymentservice.domain.PaymentIntentStatus.AUTHORIZED "
            + "and p.shareId is not null and p.providerPaymentId is not null and p.updatedAt < :cutoff "
            + "and not exists (select 1 from EscrowItem e where e.orderId = p.orderId) "
            + "and not exists (select 1 from PaymentReconciliation r where r.paymentIntentId = p.id "
            + "and r.status = com.waylo.paymentservice.domain.ReconciliationStatus.MANUAL_REVIEW) "
            + "order by p.updatedAt")
    java.util.List<UUID> findAuthorizedSharesWithoutEscrow(@Param("cutoff") java.time.Instant cutoff,
                                                           org.springframework.data.domain.Pageable pageable);
}
