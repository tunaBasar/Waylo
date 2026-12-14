package com.waylo.packagebookingservice.client;

import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;

import java.util.UUID;

@FeignClient(name = "hotel-service", path = "/api/hotels")
public interface HotelServiceClient {

    /** Raw body, kept for older callers. hotel-service wraps the hotel in its ApiResponse envelope, see {@link #getHotel}. */
    @GetMapping("/{id}")
    HotelDto getById(@PathVariable UUID id);

    /** GET /api/hotels/{id} with the ApiResponse envelope ({data: HotelResponse}). 404 for unknown or unpublished hotels. */
    @GetMapping("/{id}")
    Envelope<HotelDto> getHotel(@PathVariable("id") UUID id);

    /** GET /api/hotels/{hotelId}/room-types/{roomTypeId}: 404 when the room type does not belong to the hotel. */
    @GetMapping("/{hotelId}/room-types/{roomTypeId}")
    Envelope<RoomTypeDto> getRoomType(@PathVariable("hotelId") UUID hotelId, @PathVariable("roomTypeId") UUID roomTypeId);

    record Envelope<T>(T data) {}

    record HotelDto(
            UUID id,
            String name,
            String city,
            String country,
            int starRating,
            boolean active,
            UUID coverMediaId,
            String coverCredit
    ) {
        public HotelDto(UUID id, String name, String city, String country, int starRating, boolean active) {
            this(id, name, city, country, starRating, active, null, null);
        }
    }

    record RoomTypeDto(UUID id, UUID hotelId, String name) {}
}
