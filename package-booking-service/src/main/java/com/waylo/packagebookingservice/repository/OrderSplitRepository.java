package com.waylo.packagebookingservice.repository;

import com.waylo.packagebookingservice.domain.OrderSplit;
import com.waylo.packagebookingservice.domain.SplitStatus;
import jakarta.persistence.LockModeType;
import jakarta.persistence.QueryHint;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.jpa.repository.QueryHints;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface OrderSplitRepository extends JpaRepository<OrderSplit, UUID> {

    boolean existsByOrderIdAndStatus(UUID orderId, SplitStatus status);

    List<OrderSplit> findByOrderIdInAndStatus(Collection<UUID> orderIds, SplitStatus status);

    /** Serializes every state change of one split (share paid concurrently, expiry vs. last payment). */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select s from OrderSplit s where s.orderId = :id")
    Optional<OrderSplit> findByIdForUpdate(@Param("id") UUID id);

    /** Like the pending order expiry: skip a split another transaction holds, the next run retries. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @QueryHints(@QueryHint(name = "jakarta.persistence.lock.timeout", value = "-2"))
    @Query("select s from OrderSplit s where s.orderId = :id")
    Optional<OrderSplit> findByIdForUpdateSkipLocked(@Param("id") UUID id);

    @Query("select s.orderId from OrderSplit s where s.status = com.waylo.packagebookingservice.domain.SplitStatus.OPEN "
            + "and s.deadlineAt < :now order by s.deadlineAt")
    List<UUID> findOverdueOpenIds(@Param("now") Instant now, Pageable pageable);
}
