package com.waylo.carrentalservice.controller;

import com.waylo.carrentalservice.dto.ApiResponse;
import com.waylo.carrentalservice.service.RentalPickupService;
import com.waylo.carrentalservice.service.RentalPickupService.PickupRequest;
import com.waylo.carrentalservice.service.RentalPickupService.PickupResponse;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

/** DECISIONS-3112 1.1: internal, idempotent pickup called by the QR scan of package-booking-service. */
@RestController
@RequestMapping("/internal/rentals")
public class InternalRentalPickupController {

    private final RentalPickupService pickups;

    public InternalRentalPickupController(RentalPickupService pickups) { this.pickups = pickups; }

    @PostMapping("/{id}/pickup")
    public ApiResponse<PickupResponse> pickup(@PathVariable UUID id, @RequestBody(required = false) PickupRequest req) {
        return ApiResponse.of(pickups.pickup(id, req));
    }
}
