package com.waylo.hotelservice.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.waylo.hotelservice.domain.CancellationPolicy;
import com.waylo.hotelservice.domain.MealPlan;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

/** Dated search result: the hotel plus the cheapest offer of the requested stay. */
public record HotelSearchItem(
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
        @JsonInclude(JsonInclude.Include.ALWAYS) CheapestOffer cheapestOffer
) {
    public record CheapestOffer(
            BigDecimal totalAmount,
            String currency,
            int nights,
            String roomTypeName,
            String ratePlanName,
            MealPlan mealPlan,
            CancellationPolicy cancellationPolicy,
            Integer freeCancellationDaysBefore
    ) {
        public static CheapestOffer of(AvailableOfferResponse o) {
            return new CheapestOffer(o.totalAmount(), o.currency(), o.nights(), o.roomTypeName(),
                    o.ratePlanName(), o.mealPlan(), o.cancellationPolicy(), o.freeCancellationDaysBefore());
        }
    }

    public static HotelSearchItem of(HotelResponse h, CheapestOffer offer) {
        return new HotelSearchItem(h.id(), h.organizationId(), h.name(), h.city(), h.country(), h.address(),
                h.starRating(), h.description(), h.latitude(), h.longitude(), h.active(), h.roomCount(),
                h.createdAt(), h.updatedAt(), h.averageScore(), h.reviewCount(), h.publicationStatus(),
                h.contentVersion(), h.coverMediaId(), h.coverCredit(), offer);
    }
}
