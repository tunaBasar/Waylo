package com.waylo.packagebookingservice.repository;

import com.waylo.packagebookingservice.domain.CuratedPackage;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

public interface CuratedPackageRepository extends JpaRepository<CuratedPackage, UUID> {

    /** Folds Turkish letters and case, the same as {@code CuratedPackageService.fold} on the Java side. */
    String FOLD_CITY = "lower(translate(city, 'ÇĞİIÖŞÜÂÎÛçğıöşüâîû', 'cgiiosuaiucgiosuaiu'))";

    /** CURATED-PACKAGES-CONTRACT.md 4.1: PUBLISHED, window not ended, optional folded city, newest publishedAt first. */
    @Query(value = "SELECT * FROM curated_packages WHERE status = 'PUBLISHED' AND (start_to IS NULL OR start_to >= :today)"
            + " AND (CAST(:city AS text) IS NULL OR " + FOLD_CITY + " = CAST(:city AS text))"
            + " ORDER BY published_at DESC NULLS LAST, id",
            countQuery = "SELECT count(*) FROM curated_packages WHERE status = 'PUBLISHED' AND (start_to IS NULL OR start_to >= :today)"
            + " AND (CAST(:city AS text) IS NULL OR " + FOLD_CITY + " = CAST(:city AS text))",
            nativeQuery = true)
    Page<CuratedPackage> findPublic(@Param("today") LocalDate today, @Param("city") String foldedCity, Pageable pageable);

    /**
     * z4 (D135 follow-up): like findPublic, plus "the whole trip fits between dateFrom and dateTo": a start day exists in
     * the package window, not before dateFrom (and today), and start + nights (the check-out day) is not after dateTo.
     */
    String FITS = " AND (CAST(:dateFrom AS date) IS NULL OR start_to IS NULL OR start_to >= CAST(:dateFrom AS date))"
            + " AND (CAST(:dateTo AS date) IS NULL OR GREATEST(COALESCE(start_from, :today), COALESCE(CAST(:dateFrom AS date), :today),"
            + " :today) + CAST(nights AS int) <= CAST(:dateTo AS date))";

    @Query(value = "SELECT * FROM curated_packages WHERE status = 'PUBLISHED' AND (start_to IS NULL OR start_to >= :today)"
            + " AND (CAST(:city AS text) IS NULL OR " + FOLD_CITY + " = CAST(:city AS text))" + FITS
            + " ORDER BY published_at DESC NULLS LAST, id",
            countQuery = "SELECT count(*) FROM curated_packages WHERE status = 'PUBLISHED' AND (start_to IS NULL OR start_to >= :today)"
            + " AND (CAST(:city AS text) IS NULL OR " + FOLD_CITY + " = CAST(:city AS text))" + FITS,
            nativeQuery = true)
    Page<CuratedPackage> findPublicInDates(@Param("today") LocalDate today, @Param("city") String foldedCity,
                                           @Param("dateFrom") LocalDate dateFrom, @Param("dateTo") LocalDate dateTo,
                                           Pageable pageable);

    List<CuratedPackage> findByOrganizationIdAndStatusNotOrderByUpdatedAtDesc(UUID organizationId, CuratedPackage.Status status);

    long countByOrganizationIdAndStatusNot(UUID organizationId, CuratedPackage.Status status);

    @Query("select p from CuratedPackage p where (:status is null or p.status = :status)"
            + " and (:ownerType is null or p.ownerType = :ownerType) order by p.updatedAt desc, p.id")
    Page<CuratedPackage> findForAdmin(@Param("status") CuratedPackage.Status status,
                                      @Param("ownerType") CuratedPackage.OwnerType ownerType, Pageable pageable);
}
