package com.waylo.packagebookingservice.tour;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.UUID;

public interface TourRepository extends JpaRepository<Tour, UUID> {

    /** Folds Turkish letters and case, the same as {@code TourService.fold}. */
    String FOLD_CITY = "lower(translate(departure_city, 'ÇĞİIÖŞÜÂÎÛçğıöşüâîû', 'cgiiosuaiucgiosuaiu'))";

    @Query(value = "SELECT * FROM tours WHERE status = 'PUBLISHED'"
            + " AND (CAST(:city AS text) IS NULL OR " + FOLD_CITY + " = CAST(:city AS text))"
            // tours with a departure on sale first, by their next departure; tours with none last (DECISIONS-3112 8)
            + " ORDER BY (SELECT min(d.start_date) FROM tour_departures d WHERE d.tour_id = tours.id"
            + " AND d.state IN ('OPEN', 'GUARANTEED') AND d.start_date >= current_date) NULLS LAST, published_at DESC NULLS LAST, id",
            countQuery = "SELECT count(*) FROM tours WHERE status = 'PUBLISHED'"
            + " AND (CAST(:city AS text) IS NULL OR " + FOLD_CITY + " = CAST(:city AS text))",
            nativeQuery = true)
    Page<Tour> findPublic(@Param("city") String foldedCity, Pageable pageable);

    /** D127: every published tour; the public list filters, sorts and pages them after the sale rules. */
    List<Tour> findByStatus(Tour.Status status);

    List<Tour> findByOrganizationIdAndStatusNotOrderByUpdatedAtDesc(UUID organizationId, Tour.Status status);

    @Query("select t from Tour t where (:status is null or t.status = :status) order by t.updatedAt desc, t.id")
    Page<Tour> findForAdmin(@Param("status") Tour.Status status, Pageable pageable);
}
