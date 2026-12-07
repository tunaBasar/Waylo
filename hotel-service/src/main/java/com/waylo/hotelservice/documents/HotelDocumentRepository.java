package com.waylo.hotelservice.documents;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface HotelDocumentRepository extends JpaRepository<HotelDocument, UUID> {

    List<HotelDocument> findByOrganizationIdOrderByCreatedAtDesc(UUID organizationId);

    Optional<HotelDocument> findByIdAndOrganizationId(UUID id, UUID organizationId);

    List<HotelDocument> findByStatusOrderByCreatedAtAsc(HotelDocumentStatus status);

    /** Hotels with at least one APPROVED tourism certificate where every one has ended before {@code today}. */
    @Query(value = "SELECT hotel_id FROM hotel_documents WHERE type = 'TOURISM_CERTIFICATE' AND status = 'APPROVED' "
            + "AND hotel_id IS NOT NULL GROUP BY hotel_id "
            + "HAVING COUNT(*) FILTER (WHERE valid_until IS NULL OR valid_until >= :today) = 0", nativeQuery = true)
    List<UUID> findHotelIdsWithOnlyExpiredApprovedTourism(@Param("today") LocalDate today);

    List<HotelDocument> findByTypeAndStatus(HotelDocumentType type, HotelDocumentStatus status);

    List<HotelDocument> findByHotelIdAndTypeAndStatusOrderByCreatedAtDesc(UUID hotelId, HotelDocumentType type,
                                                                         HotelDocumentStatus status);
}
