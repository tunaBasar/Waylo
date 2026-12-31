package com.waylo.packagebookingservice.client;

import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/** Internal hotel-service hold API. Signed X-Service-Token is added globally (service-auth-common). */
@FeignClient(name = "hotel-service", contextId = "hotelHoldClient", path = "/internal/hotel-holds",
        configuration = HotelHoldFeignConfig.class)
public interface HotelHoldClient {

    @PostMapping
    Envelope<HoldDto> hold(@RequestBody HoldRequest request);

    @PostMapping("/{holdId}/confirm")
    Envelope<HoldDto> confirm(@PathVariable("holdId") UUID holdId);

    @PostMapping("/{holdId}/release")
    Envelope<HoldDto> release(@PathVariable("holdId") UUID holdId);

    /** SPLIT-BILL-CONTRACT.md section 4: HELD hold expiry becomes until (never shortens). 409 for other states. */
    @PostMapping("/{holdId}/extend")
    Envelope<Object> extend(@PathVariable("holdId") UUID holdId, @RequestBody ExtendRequest request);

    record ExtendRequest(Instant until) {}

    record HoldRequest(UUID quoteId, String idempotencyKey, UUID principalUserId, UUID orderCorrelationId) {}

    record Envelope<T>(boolean success, T data, String message) {}

    record HoldDto(
            UUID holdId,
            UUID quoteId,
            UUID hotelId,
            UUID organizationId,
            UUID roomTypeId,
            UUID ratePlanId,
            LocalDate checkIn,
            LocalDate checkOut,
            int nights,
            int rooms,
            String status,
            String currency,
            BigDecimal totalAmount,
            Instant expiresAt,
            String cancellationPolicy,
            Integer freeCancellationDaysBefore,
            String hotelName,
            String roomTypeName,
            Integer adults,
            List<Integer> childrenAges,
            /** D121: who sleeps in which room, from hotel-service RoomGroupSplit at the hold; null when the hotel did not say. */
            List<RoomGuest> roomGuests
    ) {
        public HoldDto(UUID holdId, UUID quoteId, UUID hotelId, UUID organizationId, UUID roomTypeId, UUID ratePlanId,
                       LocalDate checkIn, LocalDate checkOut, int nights, int rooms, String status, String currency,
                       BigDecimal totalAmount, Instant expiresAt, String cancellationPolicy, Integer freeCancellationDaysBefore,
                       String hotelName, String roomTypeName, Integer adults, List<Integer> childrenAges) {
            this(holdId, quoteId, hotelId, organizationId, roomTypeId, ratePlanId, checkIn, checkOut, nights, rooms, status,
                    currency, totalAmount, expiresAt, cancellationPolicy, freeCancellationDaysBefore, hotelName, roomTypeName,
                    adults, childrenAges, null);
        }
    }

    /** One room of a held stay: adults and the ages of the children in it. */
    public record RoomGuest(int adults, List<Integer> childrenAges) {}
}
