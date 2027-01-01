package com.waylo.busservice.repository;

import com.waylo.busservice.domain.BusDocument;
import com.waylo.busservice.domain.DocumentStatus;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

public interface BusDocumentRepository extends JpaRepository<BusDocument, UUID> {

    /** Admin list pages (hog 01.01.2027): one status oldest first, or all with PENDING first then newest. */
    org.springframework.data.domain.Page<BusDocument> findByStatus(DocumentStatus status, org.springframework.data.domain.Pageable pageable);

    @org.springframework.data.jpa.repository.Query(value = "select d from BusDocument d order by case when d.status = 'PENDING' then 0 else 1 end, d.createdAt desc, d.id",
            countQuery = "select count(d) from BusDocument d")
    org.springframework.data.domain.Page<BusDocument> adminPage(org.springframework.data.domain.Pageable pageable);

    List<BusDocument> findByOrganizationIdOrderByCreatedAtDesc(UUID organizationId);

    List<BusDocument> findByOrganizationIdAndBusIdIsNull(UUID organizationId);

    List<BusDocument> findByBusId(UUID vehicleId);

    List<BusDocument> findByBusIdIn(Collection<UUID> vehicleIds);

    List<BusDocument> findByOrganizationIdIn(Collection<UUID> organizationIds);

    List<BusDocument> findByStatusOrderByCreatedAt(DocumentStatus status);

    List<BusDocument> findAllByOrderByCreatedAtDesc();

    List<BusDocument> findByTypeAndDocumentNumber(com.waylo.busservice.domain.DocumentType type, String documentNumber);
}
