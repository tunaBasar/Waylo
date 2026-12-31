package com.waylo.authservice.repository;

import com.waylo.authservice.domain.Organization;
import com.waylo.authservice.domain.OrganizationStatus;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface OrganizationRepository extends JpaRepository<Organization, UUID> {

    List<Organization> findByStatus(OrganizationStatus status);

    Page<Organization> findByStatus(OrganizationStatus status, Pageable pageable);

    Page<Organization> findByStatusNot(OrganizationStatus status, Pageable pageable);

    /** Submitted applications only: a draft that was never sent is not waiting work (contract 5.2). */
    Page<Organization> findByStatusAndSubmittedAtIsNotNull(OrganizationStatus status, Pageable pageable);

    /** Drafts: PENDING organizations whose application was never sent or was returned. */
    Page<Organization> findByStatusAndSubmittedAtIsNull(OrganizationStatus status, Pageable pageable);
}
