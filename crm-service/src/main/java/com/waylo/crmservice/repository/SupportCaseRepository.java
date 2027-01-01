package com.waylo.crmservice.repository;

import com.waylo.crmservice.domain.SupportCase;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface SupportCaseRepository extends JpaRepository<SupportCase, UUID> {
    List<SupportCase> findTop200ByCustomerIdOrderByCreatedAtDesc(UUID customerId);
    List<SupportCase> findTop200BySupplierOrganizationIdOrderByCreatedAtDesc(UUID organizationId);
    /** D148: the cases of some hotels of the organization (hotel-scoped employees). */
    List<SupportCase> findTop200BySupplierOrganizationIdAndHotelIdInOrderByCreatedAtDesc(UUID organizationId, java.util.Collection<UUID> hotelIds);
    long countByCustomerIdAndOrderIdIsNullAndStatusNot(UUID customerId, SupportCase.Status status);
    List<SupportCase> findTop200ByOrderByCreatedAtDesc();
    List<SupportCase> findByOrderIdIn(java.util.Collection<UUID> orderIds);
    List<SupportCase> findTop200ByStatusOrderByCreatedAtDesc(SupportCase.Status status);
    /** D134 "Bekleyen işler": open car return disputes without an outcome, oldest first. */
    List<SupportCase> findTop50BySubjectAndOrderIdIsNotNullAndOutcomeIsNullAndStatusNotOrderByCreatedAtAsc(String subject, SupportCase.Status status);
    /** Admin list pages (hog 01.01.2027), stable order createdAt desc then id: an answer never moves a row. */
    org.springframework.data.domain.Page<SupportCase> findByStatusIn(java.util.Collection<SupportCase.Status> statuses, org.springframework.data.domain.Pageable pageable);
}
