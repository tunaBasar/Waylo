package com.waylo.hotelservice.discovery;

import com.waylo.hotelservice.dto.HotelResponse;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/** Response shapes of GET /api/hotels/discover and GET /api/hotels/{id}/calendar. */
public final class DiscoveryDtos {

    private DiscoveryDtos() {}

    public record Money(BigDecimal amount, String currency) {}

    /** One night of the hotel calendar: bookable for a 1-night stay starting that night, at that lowest price. */
    public record CalendarDay(LocalDate date, boolean available, Money price) {}

    /** Public HotelResponse fields plus the cheapest 1-night stay in the discover window. */
    public record HotelDiscoveryItem(
            UUID id,
            UUID organizationId,
            String name,
            String city,
            String country,
            String address,
            int starRating,
            String description,
            BigDecimal latitude,
            BigDecimal longitude,
            boolean active,
            int roomCount,
            Instant createdAt,
            Instant updatedAt,
            Double averageScore,
            long reviewCount,
            String publicationStatus,
            long contentVersion,
            UUID coverMediaId,
            String coverCredit,
            Money fromPrice,
            LocalDate fromDate,
            int availableNights
    ) {
        /** Without a cover credit (the credit is filled together with the cover for a page of results). */
        public HotelDiscoveryItem(UUID id, UUID organizationId, String name, String city, String country, String address,
                                  int starRating, String description, BigDecimal latitude, BigDecimal longitude,
                                  boolean active, int roomCount, Instant createdAt, Instant updatedAt,
                                  Double averageScore, long reviewCount, String publicationStatus, long contentVersion,
                                  UUID coverMediaId, Money fromPrice, LocalDate fromDate, int availableNights) {
            this(id, organizationId, name, city, country, address, starRating, description, latitude, longitude, active,
                    roomCount, createdAt, updatedAt, averageScore, reviewCount, publicationStatus, contentVersion,
                    coverMediaId, null, fromPrice, fromDate, availableNights);
        }
        static HotelDiscoveryItem of(HotelResponse h, Money fromPrice, LocalDate fromDate, int availableNights) {
            return new HotelDiscoveryItem(h.id(), h.organizationId(), h.name(), h.city(), h.country(), h.address(),
                    h.starRating(), h.description(), h.latitude(), h.longitude(), h.active(), h.roomCount(),
                    h.createdAt(), h.updatedAt(), h.averageScore(), h.reviewCount(), h.publicationStatus(),
                    h.contentVersion(), h.coverMediaId(), h.coverCredit(), fromPrice, fromDate, availableNights);
        }
    }

    /** One page of discover results plus the total number of matching hotels before paging. */
    public record DiscoveryPage(List<HotelDiscoveryItem> items, long total) {}
}
