package com.waylo.crmservice.repository;

import com.waylo.crmservice.domain.GroupPassenger;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

public interface GroupPassengerRepository extends JpaRepository<GroupPassenger, UUID> {
    List<GroupPassenger> findByRequestIdOrderByPositionAsc(UUID requestId);

    long countByRequestId(UUID requestId);

    /** [requestId, passenger count] of a page of requests in one query. */
    @Query("select p.requestId, count(p) from GroupPassenger p where p.requestId in :ids group by p.requestId")
    List<Object[]> countByRequestIds(@Param("ids") java.util.Collection<UUID> requestIds);

    @Modifying
    @Query("delete from GroupPassenger p where p.requestId = :requestId")
    int deleteByRequest(@Param("requestId") UUID requestId);

    /** DECISIONS-3112-CONTRACT 7.4: rows whose last travel day + 30 days has passed. */
    @Modifying
    @Query("delete from GroupPassenger p where p.deleteAfter < :today")
    int deleteDue(@Param("today") LocalDate today);
}
