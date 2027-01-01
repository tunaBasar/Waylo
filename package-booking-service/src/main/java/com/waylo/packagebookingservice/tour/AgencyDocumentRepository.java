package com.waylo.packagebookingservice.tour;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface AgencyDocumentRepository extends JpaRepository<AgencyDocument, UUID> {

    List<AgencyDocument> findByOrganizationIdOrderByCreatedAtDesc(UUID organizationId);

    /** D127: the documents of many agencies in one query (the public list). */
    List<AgencyDocument> findByOrganizationIdInOrderByCreatedAtDesc(java.util.Collection<UUID> organizationIds);

    List<AgencyDocument> findByStatusOrderByCreatedAtAsc(AgencyDocument.Status status);

    List<AgencyDocument> findAllByOrderByCreatedAtDesc();
}
