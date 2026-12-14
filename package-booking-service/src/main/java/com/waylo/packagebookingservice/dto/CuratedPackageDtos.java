package com.waylo.packagebookingservice.dto;

import com.waylo.packagebookingservice.domain.CuratedPackage;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/** D118 JSON shapes (CURATED-PACKAGES-CONTRACT.md 4.5). Field names are binding for the web and app clients. */
public final class CuratedPackageDtos {

    private CuratedPackageDtos() {}

    public record Hotel(UUID id, String name, Integer stars, UUID coverMediaId, String coverCredit,
                        UUID roomTypeId, String roomTypeName) {}

    public record Transport(String mode, String originCity) {}

    public record Car(UUID branchId, String branchName, String category) {}

    /** Public package ({@code CuratedPackage}). */
    public record PublicPackage(UUID id, String ownerType, String creatorName, String title, String summary,
                                String description, String city, int nights, LocalDate startFrom, LocalDate startTo,
                                Hotel hotel, Transport transport, Car car, Instant publishedAt) {}

    /** Partner and admin package ({@code ManagedCuratedPackage}): the public fields plus the management fields, flat. */
    public record ManagedPackage(UUID id, String ownerType, String creatorName, String title, String summary,
                                 String description, String city, int nights, LocalDate startFrom, LocalDate startTo,
                                 Hotel hotel, Transport transport, Car car, Instant publishedAt,
                                 String status, String rejectionReason, UUID organizationId,
                                 Instant createdAt, Instant updatedAt, Instant submittedAt, long orderCount) {}

    public record PublicPage(List<PublicPackage> items, int page, int size, long total) {}

    public record ManagedPage(List<ManagedPackage> items, int page, int size, long total) {}

    /** {@code CuratedPackageRequest}: the body of POST and PUT. Checked by the service (422 PACKAGE_INVALID + field). */
    public record Request(String title, String summary, String description, Integer nights,
                          LocalDate startFrom, LocalDate startTo,
                          UUID hotelId, UUID roomTypeId, String roomTypeName,
                          String transportMode, String originCity,
                          UUID carBranchId, String carBranchName, String carCategory) {}

    public record RejectRequest(String reason) {}

    public static PublicPackage toPublic(CuratedPackage p) {
        return new PublicPackage(p.getId(), p.getOwnerType().name(), p.getCreatorName(), p.getTitle(), p.getSummary(),
                p.getDescription(), p.getCity(), p.getNights() == null ? 0 : p.getNights(), p.getStartFrom(), p.getStartTo(),
                hotel(p), new Transport(p.getTransportMode().name(), p.getOriginCity()), car(p), p.getPublishedAt());
    }

    public static ManagedPackage toManaged(CuratedPackage p, long orderCount) {
        return new ManagedPackage(p.getId(), p.getOwnerType().name(), p.getCreatorName(), p.getTitle(), p.getSummary(),
                p.getDescription(), p.getCity(), p.getNights() == null ? 0 : p.getNights(), p.getStartFrom(), p.getStartTo(),
                hotel(p), new Transport(p.getTransportMode().name(), p.getOriginCity()), car(p), p.getPublishedAt(),
                p.getStatus().name(), p.getRejectionReason(), p.getOrganizationId(),
                p.getCreatedAt(), p.getUpdatedAt(), p.getSubmittedAt(), orderCount);
    }

    private static Hotel hotel(CuratedPackage p) {
        return new Hotel(p.getHotelId(), p.getHotelName(), p.getHotelStars() == null ? null : p.getHotelStars().intValue(),
                p.getCoverMediaId(), p.getCoverCredit(), p.getRoomTypeId(), p.getRoomTypeName());
    }

    private static Car car(CuratedPackage p) {
        return p.getCarBranchId() == null ? null : new Car(p.getCarBranchId(), p.getCarBranchName(), p.getCarCategory());
    }
}
