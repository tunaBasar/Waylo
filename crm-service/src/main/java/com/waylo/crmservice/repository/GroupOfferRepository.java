package com.waylo.crmservice.repository;

import com.waylo.crmservice.domain.GroupOffer;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface GroupOfferRepository extends JpaRepository<GroupOffer, UUID> {
    Optional<GroupOffer> findFirstByRequestIdOrderByCreatedAtDesc(UUID requestId);
    List<GroupOffer> findByRequestIdOrderByCreatedAtDesc(UUID requestId);
    long countByRequestId(UUID requestId);
    /** The offers of a page of requests in one query, newest first (the admin list keeps the newest per request). */
    List<GroupOffer> findByRequestIdInOrderByCreatedAtDesc(java.util.Collection<UUID> requestIds);
    List<GroupOffer> findByStatusAndValidUntilBefore(GroupOffer.Status status, LocalDate day);
}
