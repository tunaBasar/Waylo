package com.waylo.hotelservice.documents;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface HotelDocumentRepository extends JpaRepository<HotelDocument, UUID> {

    List<HotelDocument> findByOrganizationIdOrderByCreatedAtDesc(UUID organizationId);

    Optional<HotelDocument> findByIdAndOrganizationId(UUID id, UUID organizationId);

    List<HotelDocument> findByStatusOrderByCreatedAtAsc(HotelDocumentStatus status);

    List<HotelDocument> findByTypeAndStatus(HotelDocumentType type, HotelDocumentStatus status);

    List<HotelDocument> findByHotelIdAndTypeAndStatusOrderByCreatedAtDesc(UUID hotelId, HotelDocumentType type,
                                                                         HotelDocumentStatus status);
}
