package com.waylo.hotelservice.amenity;

import com.waylo.hotelservice.amenity.AmenityDtos.CatalogueItem;
import com.waylo.hotelservice.amenity.AmenityDtos.HotelAmenities;
import com.waylo.hotelservice.amenity.AmenityDtos.UpdateRequest;
import com.waylo.hotelservice.dto.ApiResponse;
import com.waylo.hotelservice.security.HotelAccessGuard;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

/** D123 section 5: amenity catalogue (public), a hotel's amenities (public read, partner write). */
@RestController
@RequestMapping("/api/hotels")
public class AmenityController {

    private final AmenityService amenityService;
    private final HotelAccessGuard accessGuard;

    public AmenityController(AmenityService amenityService, HotelAccessGuard accessGuard) {
        this.amenityService = amenityService;
        this.accessGuard = accessGuard;
    }

    @GetMapping("/amenity-catalogue")
    public ResponseEntity<ApiResponse<List<CatalogueItem>>> catalogue() {
        return ResponseEntity.ok(ApiResponse.of(amenityService.catalogue()));
    }

    @GetMapping("/{hotelId}/amenities")
    public ResponseEntity<ApiResponse<HotelAmenities>> get(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId,
            @RequestHeader(value = "X-User-Role", required = false) String role,
            @PathVariable UUID hotelId,
            @RequestParam(defaultValue = "false") boolean includeInactive) {
        if (includeInactive) {
            accessGuard.requireHotelManage(userId, hotelId);
        } else {
            accessGuard.requireReadable(userId, role, hotelId);
        }
        return ResponseEntity.ok(ApiResponse.of(amenityService.get(hotelId, includeInactive)));
    }

    /** Edited directly at any publication state: amenities are not part of the reviewed content (5.2). */
    @PutMapping("/{hotelId}/amenities")
    public ResponseEntity<ApiResponse<HotelAmenities>> update(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId,
            @PathVariable UUID hotelId,
            @RequestBody UpdateRequest request) {
        accessGuard.requireHotelManage(userId, hotelId);
        return ResponseEntity.ok(ApiResponse.of(amenityService.update(hotelId, request), "Amenities updated"));
    }
}
