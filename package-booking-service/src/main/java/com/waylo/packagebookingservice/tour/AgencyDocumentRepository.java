package com.waylo.packagebookingservice.tour;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface AgencyDocumentRepository extends JpaRepository<AgencyDocument, UUID> {

    List<AgencyDocument> findByOrganizationIdOrderByCreatedAtDesc(UUID organizationId);

    List<AgencyDocument> findByStatusOrderByCreatedAtAsc(AgencyDocument.Status status);

    List<AgencyDocument> findAllByOrderByCreatedAtDesc();
}
