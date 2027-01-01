package com.waylo.carrentalservice.repository;

import com.waylo.carrentalservice.domain.CarDocument;
import com.waylo.carrentalservice.domain.DocumentStatus;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

public interface CarDocumentRepository extends JpaRepository<CarDocument, UUID> {

    /** Admin list pages (hog 01.01.2027): one status newest first, or all with PENDING first then newest. */
    org.springframework.data.domain.Page<CarDocument> findByStatus(DocumentStatus status, org.springframework.data.domain.Pageable pageable);

    @org.springframework.data.jpa.repository.Query(value = "select d from CarDocument d order by case when d.status = 'PENDING' then 0 else 1 end, d.createdAt desc, d.id",
            countQuery = "select count(d) from CarDocument d")
    org.springframework.data.domain.Page<CarDocument> adminPage(org.springframework.data.domain.Pageable pageable);

    List<CarDocument> findByOrganizationIdOrderByCreatedAtDesc(UUID organizationId);

    List<CarDocument> findByOrganizationIdAndVehicleIdIsNull(UUID organizationId);

    List<CarDocument> findByVehicleId(UUID vehicleId);

    List<CarDocument> findByVehicleIdIn(Collection<UUID> vehicleIds);

    List<CarDocument> findByOrganizationIdIn(Collection<UUID> organizationIds);

    List<CarDocument> findByStatusOrderByCreatedAt(DocumentStatus status);

    List<CarDocument> findAllByOrderByCreatedAtDesc();

    List<CarDocument> findByTypeAndDocumentNumber(com.waylo.carrentalservice.domain.DocumentType type, String documentNumber);
}
