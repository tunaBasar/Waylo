package com.waylo.crmservice.controller;

import com.waylo.crmservice.dto.ApiResponse;
import com.waylo.crmservice.dto.FavouriteDtos.FavouriteHotelResponse;
import com.waylo.crmservice.service.FavouriteService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

/** Favourite hotels. Identity comes from the gateway (X-User-Id), own data only. */
@RestController
public class FavouriteController {

    private final FavouriteService service;

    public FavouriteController(FavouriteService service) {
        this.service = service;
    }

    @GetMapping("/api/favourites/hotels")
    public ResponseEntity<ApiResponse<List<FavouriteHotelResponse>>> list(@RequestHeader("X-User-Id") UUID userId) {
        return ResponseEntity.ok(ApiResponse.of(service.list(userId)));
    }

    @PutMapping("/api/favourites/hotels/{hotelId}")
    public ResponseEntity<Void> add(@RequestHeader("X-User-Id") UUID userId, @PathVariable UUID hotelId) {
        service.add(userId, hotelId);
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/api/favourites/hotels/{hotelId}")
    public ResponseEntity<Void> remove(@RequestHeader("X-User-Id") UUID userId, @PathVariable UUID hotelId) {
        service.remove(userId, hotelId);
        return ResponseEntity.noContent().build();
    }
}
