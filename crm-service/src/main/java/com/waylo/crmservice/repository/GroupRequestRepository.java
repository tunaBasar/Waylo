package com.waylo.crmservice.repository;

import com.waylo.crmservice.domain.GroupRequest;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

public interface GroupRequestRepository extends JpaRepository<GroupRequest, UUID> {
    List<GroupRequest> findTop200ByCustomerIdOrderByCreatedAtDesc(UUID customerId);
    List<GroupRequest> findTop200ByOrderByCreatedAtDesc();
    List<GroupRequest> findTop200ByStatusOrderByCreatedAtDesc(GroupRequest.Status status);
    List<GroupRequest> findByStatusInOrderByCreatedAtAsc(Collection<GroupRequest.Status> statuses);
    /** Admin list pages (hog 01.01.2027), stable order createdAt desc then id. */
    org.springframework.data.domain.Page<GroupRequest> findByStatusIn(Collection<GroupRequest.Status> statuses, org.springframework.data.domain.Pageable pageable);
    long countByCustomerIdAndStatusIn(UUID customerId, Collection<GroupRequest.Status> statuses);
}
