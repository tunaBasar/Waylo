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

    org.springframework.data.domain.Page<HotelDocument> findByStatus(HotelDocumentStatus status, org.springframework.data.domain.Pageable pageable);

    /**
     * Hotels without an APPROVED, unexpired tourism certificate that had one: every approved one ended before
     * {@code today} or an approval was taken back (contract 5.7). Also every hotel of an organization whose tax
     * certificate approval was taken back and that has no other APPROVED, unexpired tax certificate.
     */
    @Query(value = "SELECT hotel_id FROM hotel_documents WHERE type = 'TOURISM_CERTIFICATE' "
            + "AND (status = 'APPROVED' OR approval_revoked_at IS NOT NULL) AND hotel_id IS NOT NULL GROUP BY hotel_id "
            + "HAVING COUNT(*) FILTER (WHERE status = 'APPROVED' AND (valid_until IS NULL OR valid_until >= :today)) = 0 "
            + "UNION SELECT h.id FROM hotels h WHERE h.organization_id IN (SELECT organization_id FROM hotel_documents "
            + "WHERE type = 'TAX_CERTIFICATE' GROUP BY organization_id "
            + "HAVING COUNT(*) FILTER (WHERE approval_revoked_at IS NOT NULL) > 0 "
            + "AND COUNT(*) FILTER (WHERE status = 'APPROVED' AND (valid_until IS NULL OR valid_until >= :today)) = 0)",
            nativeQuery = true)
    List<UUID> findHotelIdsWithOnlyExpiredApprovedTourism(@Param("today") LocalDate today);

    List<HotelDocument> findByTypeAndStatus(HotelDocumentType type, HotelDocumentStatus status);

    List<HotelDocument> findByTypeAndDocumentNumber(HotelDocumentType type, String documentNumber);

    List<HotelDocument> findByHotelIdAndTypeAndStatusOrderByCreatedAtDesc(UUID hotelId, HotelDocumentType type,
                                                                         HotelDocumentStatus status);
}
